use super::orders::{return_delivery_details, return_status};
use super::*;

pub(super) async fn staff_returns(id: &str, d: &V, can_decide: bool) -> R<Markup> {
    if id.is_empty() {
        let page = api(
            "staff_returns",
            "",
            json!({"after":d["after"],"before":d["before"]}),
        )
        .await?;
        let previous = s(&page["previous"]);
        let next = s(&page["next"]);
        return Ok(html! {
            section.orders-page {
                h2{"Pengajuan retur"}
                @if rows(&page["items"]).is_empty() {
                    p{"Tidak ada retur aktif di halaman ini."}
                    a href="/seller/returns"{"Halaman pertama"}
                }
                @for request in rows(&page["items"]) {
                    @let id = s(&request["id"]);
                    article.order-heading {
                        a href=(format!("/seller/returns/{}",encode(id))){(id)}
                        span.order-status{(return_status(s(&request["status"])))}
                    }
                }
                @if !previous.is_empty() || !next.is_empty() {
                    nav aria-label="Halaman pengajuan retur" {
                        @if !previous.is_empty() {
                            a rel="prev" href=(format!("/seller/returns?before={previous}")){"Sebelumnya"}
                        }
                        @if !next.is_empty() {
                            a rel="next" href=(format!("/seller/returns?after={next}")){"Berikutnya"}
                        }
                    }
                }
            }
        });
    }
    let request = get(&format!("return_requests/{id}")).await?;
    if request == json!({}) {
        return Ok(
            html! {h2{"Pengajuan tidak ditemukan"} a href="/seller/returns"{"Kembali ke pengajuan"}},
        );
    }
    let inspected = matches!(s(&request["status"]), "inspected" | "inspection_review");
    let stock_recorded = s(&request["stock_disposition"]);
    let stock_eligible =
        inspected || matches!(s(&request["status"]), "refund_drafted" | "refund_processing" | "refunded" | "closed_no_refund");
    let order = if can_decide && (inspected || (stock_eligible && stock_recorded.is_empty())) {
        get(&format!("orders/{id}")).await?
    } else {
        V::Null
    };
    let paid_total = (can_decide && inspected && order["payment"]["status"] == "paid")
        .then(|| n(&order["financials"]["total"]));
    let movement = if can_decide && !stock_recorded.is_empty() {
        get(&format!("return_requests/{id}/internal/inventory")).await?
    } else {
        V::Null
    };
    let draft = if can_decide && request["status"] == "refund_drafted" {
        get(&format!("return_requests/{id}/internal/refund_draft")).await?
    } else {
        V::Null
    };
    Ok(html! {
        section.orders-page {
            a href="/seller/returns" {"Kembali ke pengajuan"}
            h2{"Pengajuan retur"}
            article.return-details {
                a href=(format!("/seller/orders/{}",encode(id))) {(id)}
                p.order-status {(return_status(s(&request["status"])))}
                h3{"Alasan pembeli"}
                p{(s(&request["reason"]))}
                @if !s(&request["decision_note"]).is_empty() {
                    h3{"Pesan untuk pembeli"}
                    p{(s(&request["decision_note"]))}
                }
                (return_delivery_details(&request))
            }
            @if request["status"] == "submitted" {
                @if can_decide {
                    form.return-form {
                        (hidden("op","reviewReturn")) (hidden("id",id))
                        label{"Keputusan" select name="decision" required {
                            option value="" {"Pilih keputusan"}
                            option value="approved" {"Setujui pengajuan"}
                            option value="declined" {"Tolak pengajuan"}
                        }}
                        label{"Pesan untuk pembeli" textarea name="decisionNote" required maxlength="1000" rows="4"{}}
                        button{"Simpan keputusan"}
                    }
                } @else {
                    p{"Menunggu keputusan owner."}
                }
            } @else if request["status"]=="approved" {
                p{"Menunggu pembeli mencatat resi pengembalian."}
            } @else if request["status"]=="return_shipped" {
                (action("receiveReturn",id,"Catat paket retur diterima"))
            } @else if request["status"]=="received" {
                form.return-form {
                    (hidden("op","inspectReturn")) (hidden("id",id))
                    label{"Hasil pemeriksaan" select name="result" required {
                        option value="" {"Pilih hasil"}
                        option value="checked" {"Sesuai pengajuan"}
                        option value="needs_review" {"Perlu peninjauan owner"}
                    }}
                    label{"Pesan hasil untuk pembeli" textarea name="inspectionNote" required maxlength="1000" rows="4"{}}
                    button{"Simpan hasil pemeriksaan"}
                }
            } @else if inspected {
                @if can_decide {
                    @if let Some(total) = paid_total.filter(|total| *total>0) {
                        details.return-details {
                            summary{"Siapkan draf refund"}
                            form.return-form {
                                (hidden("op","resolveReturn")) (hidden("id",id)) (hidden("resolution","draft"))
                                p{"Total pembayaran "(money(total))". Draf belum mengirim dana."}
                                label{"Nominal draf (rupiah)" input name="amount" type="number" required min="1" max=(total) step="1";}
                                label{"Catatan internal refund" textarea name="note" required maxlength="1000" rows="4"{}}
                                button{"Simpan draf refund"}
                            }
                        }
                    }
                    details.return-details {
                        summary{"Tutup retur tanpa refund"}
                        form.return-form {
                            (hidden("op","resolveReturn")) (hidden("id",id)) (hidden("resolution","close"))
                            label{"Alasan penutupan untuk pembeli" textarea name="note" required maxlength="1000" rows="4"{}}
                            button{"Konfirmasi penutupan retur"}
                        }
                    }
                } @else {
                    p{"Menunggu tindak lanjut owner atas hasil pemeriksaan."}
                }
            } @else if draft["status"]=="draft" {
                article.return-details {
                    h3{"Draf refund internal"}
                    strong{(money(n(&draft["amount"])))}
                    p{(s(&draft["note"]))}
                    form {
                        (hidden("op","resolveReturn")) (hidden("id",id)) (hidden("resolution","withdraw"))
                        (hidden("revision",&n(&draft["revision"]).to_string()))
                        button{"Tarik draf refund"}
                    }
                }
            }
            @if !stock_recorded.is_empty() {
                article.return-details {
                    h3{"Keputusan stok"}
                    p{(if stock_recorded=="restocked" {"Barang sudah dikembalikan ke stok."} else {"Barang tidak masuk kembali ke stok."})}
                    @for item in rows(&movement["items"]) {
                        p{(s(&item["sku"]))" × "(n(&item["quantity"]))}
                    }
                    @if !s(&movement["note"]).is_empty() {p{(s(&movement["note"]))}}
                }
            } @else if can_decide && stock_eligible {
                details.return-details {
                    summary{"Catat keputusan stok"}
                    form.return-form {
                        (hidden("op","returnInventory")) (hidden("id",id))
                        p{"Isi jumlah barang yang layak dijual kembali. Keputusan tersimpan langsung memperbarui stok."}
                        label for="return-inventory-disposition" {"Keputusan stok"}
                        select id="return-inventory-disposition" name="disposition" required {
                            option value="" {"Pilih keputusan stok"}
                            option value="restock" {"Kembalikan barang layak ke stok"}
                            option value="no_restock" {"Jangan masukkan ke stok"}
                        }
                        @for (index,item) in rows(&order["items"]).iter().enumerate() {
                            label {
                                (s(&item["name"])) " · " (s(&item["sku"]))
                                input type="number" name=(format!("qty_{index}")) min="0"
                                    max=(n(&item["quantity"])) step="1" value="0" required;
                            }
                        }
                        label{"Catatan keputusan stok" textarea name="stockNote" required maxlength="1000" rows="4"{}}
                        button{"Simpan keputusan stok"}
                    }
                }
            }
        }
    })
}
