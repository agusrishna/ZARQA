use super::*;

const STEPS: [(&str, &str); 5] = [
    ("awaiting_payment", "Belum bayar"),
    ("paid", "Dibayar"),
    ("processing", "Diproses"),
    ("shipped", "Dikirim"),
    ("completed", "Selesai"),
];

fn status_label(status: &str) -> &str {
    match status {
        "cancelled" => "Dibatalkan",
        _ => STEPS
            .iter()
            .find(|step| step.0 == status)
            .map_or("Status belum tersedia", |step| step.1),
    }
}

pub(super) async fn orders(seller: bool, id: &str, d: &V) -> R<Markup> {
    if seller && id == "print-awb" {
        let batch = s(&d["batch_orders"]);
        if !batch.is_empty() {
            return bulk_label_preview(batch, d).await;
        }
        return label_preview(
            s(&d["preview_order"]),
            s(&d["official_label"]),
            s(&d["paperSize"]),
        )
        .await;
    }
    if !seller && id.is_empty() {
        let requested = s(&d["status"]);
        let tab = TABS
            .iter()
            .find(|item| item.0 == requested)
            .map_or("", |item| item.0);
        let after = s(&d["after"]);
        let before = s(&d["before"]);
        let page = api(
            "buyer_orders",
            "",
            json!({"status":tab,"after":after,"before":before}),
        )
        .await?;
        return Ok(buyer_list(
            &page,
            tab,
            !after.is_empty() || !before.is_empty(),
        ));
    }
    if id.is_empty() {
        let page = api(
            "seller_orders",
            "",
            json!({"after":d["after"],"before":d["before"]}),
        )
        .await?;
        return Ok(seller_orders_page(&page));
    }

    let order = get(&format!("orders/{id}")).await?;
    let shipping = &order["shipping"];
    if seller {
        return Ok(html! {
            h2{(id)} p{(s(&order["status"]))" · "(s(&shipping["courier"]))" "(s(&shipping["waybill_number"]))}
            p{(shipping_label(shipping))}
            @if order["return_request"]["status"].is_string() {
                a href=(format!("/seller/returns/{}",encode(id))) {"Lihat pengajuan retur"}
            }
            @if printable(&order) {
                a href=(format!("/seller/orders/print-awb?id={}",encode(id))) {"Label pengiriman"}
            }
            (lines(&order["items"],false)) strong{(money(n(&order["financials"]["total"])))}
            @if shipping["biteship_order_id"].is_string() && order["payment"]["status"]=="paid"
                && order["status"]!="cancelled" {
                (action("syncShipment",id,"Cek status kurir"))
            }
            @if shipping["pickup_state"]=="requesting" {
                p{"Pickup sedang diproses. Muat ulang halaman untuk melihat status. Jika status menetap, periksa pesanan di dashboard kurir."}
            } @else if shipping["pickup_state"]=="review"
                || (shipping["biteship_order_id"].is_string() && shipping["status"]=="pending") {
                p{"Pickup perlu diperiksa di dashboard kurir sebelum membuat pengiriman baru."}
            } @else if order["status"]=="paid" && order["payment"]["status"]=="paid" && shipping["status"]=="pending" {
                (action("pickup",id,"Atur pickup"))
            }
        });
    }
    let token = s(&order["payment"]["snap_token"]);
    if d["op"] == "retry" && can_pay(&order) && !token.starts_with("MOCK-") {
        api("pay", token, V::Null).await?;
        return go(&format!("/orders/{id}"));
    }
    Ok(buyer_summary(id, &order))
}

fn seller_orders_page(page: &V) -> Markup {
    let orders = rows(&page["items"]);
    let previous = s(&page["previous"]);
    let next = s(&page["next"]);
    html! {
        h2{"Pesanan"}
        @if orders.is_empty() {
            p{"Belum ada pesanan di halaman ini."}
            a href="/seller/orders"{"Halaman pertama"}
        } @else {
            form.seller-order-batch {
                (hidden("op","bulkLabels"))
                @if orders.iter().any(printable) {
                    p{"Pilih pesanan pada halaman ini untuk mencetak pratinjau."}
                }
                @for order in orders {
                    @let id = s(&order["id"]);
                    div.seller-order-row {
                        @if printable(order) {
                            input name="orderId" type="checkbox" value=(id)
                                aria-label=(format!("Pilih label pesanan {id}"));
                        }
                        a href=(format!("/seller/orders/{}",encode(id))){(id)}
                        span{(status_label(s(&order["status"])))}
                        strong{(money(n(&order["total"])))}
                    }
                }
                @if orders.iter().any(printable) {
                    button{"Pratinjau label terpilih"}
                }
            }
        }
        @if !previous.is_empty() || !next.is_empty() {
            nav aria-label="Halaman pesanan staf" {
                @if !previous.is_empty() {
                    a rel="prev" href=(format!("/seller/orders?before={previous}")){"Sebelumnya"}
                }
                @if !next.is_empty() {
                    a rel="next" href=(format!("/seller/orders?after={next}")){"Berikutnya"}
                }
            }
        }
    }
}

pub(super) fn label_ids<'a>(ids: impl IntoIterator<Item = &'a str>) -> R<Vec<&'a str>> {
    let mut selected = Vec::new();
    for (index, id) in ids.into_iter().enumerate() {
        if index >= 20 {
            return Err("Pilih 1 sampai 20 pesanan untuk dicetak.".into());
        }
        if !valid_label_id(id) {
            return Err("ID pesanan tidak valid.".into());
        }
        if !selected.contains(&id) {
            selected.push(id);
        }
    }
    if !(1..=20).contains(&selected.len()) {
        return Err("Pilih 1 sampai 20 pesanan untuk dicetak.".into());
    }
    Ok(selected)
}

fn valid_label_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

pub(super) fn valid_bulk_job(id: &str) -> bool {
    id.len() == 64
        && id
            .bytes()
            .all(|byte| byte.is_ascii_digit() || matches!(byte, b'a'..=b'f'))
}

fn paper_selector(paper: &str) -> Markup {
    html! {
        label{"Ukuran kertas" select name="paperSize" {
            option value="10x15cm" selected[!matches!(paper, "8x10cm" | "a4")] {"10 × 15 cm"}
            option value="8x10cm" selected[paper=="8x10cm"] {"8 × 10 cm"}
            option value="a4" selected[paper=="a4"] {"A4"}
        }}
    }
}

async fn bulk_label_preview(batch: &str, data: &V) -> R<Markup> {
    let selected = match label_ids(batch.split(',')) {
        Ok(ids) => ids,
        Err(message) => {
            return Ok(html! {
                h1{"Pratinjau label massal"} p{(message)}
                a href="/seller/orders"{"Kembali ke daftar pesanan"}
            });
        }
    };
    let result = api("seller_label_orders", "", json!({"orderIds":selected})).await?;
    let labels = rows(&result)
        .iter()
        .filter(|order| printable(order))
        .collect::<Vec<_>>();
    let skipped = selected.len().saturating_sub(labels.len());
    let job = s(&data["bulk_job"]);
    let reply = &data["bulk_reply"];
    let url = s(&reply["url"]);
    let officially_linked = labels
        .iter()
        .all(|order| !s(&order["shipping"]["biteship_order_id"]).is_empty());
    Ok(html! {
        section.label-preview {
            section.label-controls {
                a href="/seller/orders"{"Kembali ke daftar pesanan"}
                h1{"Pratinjau label massal"}
                p{(labels.len())" dari "(selected.len())" pesanan siap dicetak."}
                @if skipped > 0 {
                    p{(skipped)" pesanan dilewati karena tidak ditemukan atau labelnya belum tersedia."}
                }
                @if labels.len()>=2 && skipped==0 && officially_linked {
                    form {
                        (hidden("op","startBulkLabels"))
                        (paper_selector(s(&data["bulk_paper"])))
                        button{"Siapkan PDF resmi gabungan"}
                    }
                }
                @if valid_bulk_job(job) {
                    (action("checkBulkLabels","","Cek PDF gabungan"))
                }
                @match s(&reply["status"]) {
                    "ineligible" => {p role="status" {"Pilihan belum bisa diproses sebagai satu batch resmi."}}
                    "pending" | "processing" | "requesting" => {p role="status" {"PDF sedang disiapkan. Cek kembali beberapa saat lagi."}}
                    "wait" => {p role="status" {"Tunggu 10 detik sebelum mengecek kembali."}}
                    "missing" => {p role="status" {"Job tidak ditemukan untuk pilihan ini."}}
                    "changed" => {p role="status" {"Data kiriman berubah. Periksa label terbaru di dashboard Biteship."}}
                    "failed" => {p role="status" {"Kurir gagal membuat label gabungan. Periksa label masing-masing pesanan."}}
                    "preview" => {p role="status" {"Simulasi PDF gabungan selesai untuk "(n(&reply["count"]))" pesanan."}}
                    "completed" => {
                        @if reply["partial"]==true {
                            p role="status" {(n(&reply["count"]))" dari "(n(&reply["total"]))" label siap. Periksa pesanan yang tidak tercetak."}
                        }
                        @if url.starts_with("https://") {
                            a class="btn" href=(url) target="_blank" rel="noopener noreferrer"
                                referrerpolicy="no-referrer" {"Buka PDF resmi gabungan"}
                        }
                    }
                    _ => {}
                }
                @if !labels.is_empty() {
                    (action("print","","Cetak pratinjau massal"))
                    p{"Pratinjau ini untuk pemeriksaan internal. Gunakan PDF resmi saat menyerahkan paket ke kurir."}
                }
            }
            @for order in labels {
                (label_card(s(&order["id"]), order))
            }
        }
    })
}

fn printable(order: &V) -> bool {
    let shipping = &order["shipping"];
    order["payment"]["status"] == "paid"
        && order["status"] != "cancelled"
        && matches!(
            s(&shipping["status"]),
            "ready_to_ship" | "picked_up" | "in_transit" | "delivered"
        )
        && shipping["provider_status"] != "return_in_transit"
        && !s(&shipping["waybill_number"]).trim().is_empty()
}

async fn label_preview(id: &str, pdf: &str, paper: &str) -> R<Markup> {
    if !valid_label_id(id) {
        return Ok(
            html! {h1{"Label pengiriman"} a href="/seller/orders"{"Pilih pesanan di Seller Center"}},
        );
    }
    let order = get(&format!("orders/{id}")).await?;
    if !printable(&order) {
        return Ok(html! {
            h1{"Label pengiriman"}
            p{"Label belum tersedia untuk pesanan ini."}
            a href=(format!("/seller/orders/{id}")){"Kembali ke pesanan"}
        });
    }
    let shipping = &order["shipping"];
    Ok(html! {
        section.label-preview {
            section.label-controls {
                a href=(format!("/seller/orders/{id}")){"Kembali ke pesanan"}
                h1{"Label pengiriman"}
                @if !s(&shipping["biteship_order_id"]).is_empty() {
                    form {
                        (hidden("op","carrierLabel")) (hidden("id",id))
                        (paper_selector(paper))
                        button{"Siapkan PDF resmi"}
                    }
                    @if pdf.starts_with("https://") {
                        a class="btn" href=(pdf) target="_blank" rel="noopener noreferrer"
                            referrerpolicy="no-referrer" {"Buka PDF label"}
                    }
                }
                (action("print","","Cetak pratinjau"))
                p{"Gunakan PDF resmi saat menyerahkan paket ke kurir. Pratinjau ini untuk pemeriksaan internal."}
            }
            (label_card(id, &order))
        }
    })
}

fn label_card(id: &str, order: &V) -> Markup {
    let shipping = &order["shipping"];
    let address = &shipping["address"];
    let location = ["detail", "district", "city", "province", "postalCode"]
        .iter()
        .map(|key| s(&address[*key]))
        .filter(|value| !value.trim().is_empty())
        .collect::<Vec<_>>()
        .join(", ");
    html! {
        article.print-label {
            small{"ZARQA · Pratinjau internal"}
            h2{(s(&shipping["waybill_number"]))}
            p{(s(&shipping["courier"]))" "(s(&shipping["courier_service"]))}
            h3{"Penerima"}
            b{(s(&shipping["customer_name"]))}
            p{(s(&shipping["phone"]))}
            p{(location)}
            small{"Pesanan "(id)}
        }
    }
}

pub(super) fn buyer_summary(id: &str, order: &V) -> Markup {
    if order == &json!({}) {
        return html! {h1{"Pesanan tidak ditemukan"} a href="/orders"{"Kembali ke pesanan"}};
    }
    buyer_detail(id, order)
}

fn can_pay(order: &V) -> bool {
    order["payment"]["status"] == "pending"
        && order["status"] == "awaiting_payment"
        && !s(&order["payment"]["snap_token"]).is_empty()
}

const TABS: [(&str, &str); 5] = [
    ("", "Semua"),
    ("awaiting_payment", "Belum bayar"),
    ("shipping", "Pengiriman"),
    ("completed", "Selesai"),
    ("cancelled", "Dibatalkan"),
];

fn buyer_list(page: &V, tab: &str, has_cursor: bool) -> Markup {
    let orders = rows(&page["items"]);
    let first_page = if tab.is_empty() {
        "/orders".into()
    } else {
        format!("/orders?status={tab}")
    };
    let delimiter = if tab.is_empty() { '?' } else { '&' };
    let previous = s(&page["previous"]);
    let next = s(&page["next"]);
    html! {
        section.orders-page {
            h1{"Pesanan saya"}
            nav aria-label="Filter pesanan" {
                @for (key,label) in TABS {
                    a href=(if key.is_empty(){"/orders".into()}else{format!("/orders?status={key}")})
                        aria-current=[(tab==key).then_some("page")] {(label)}
                }
            }
            @if orders.is_empty() {
                article {
                    @if has_cursor {
                        p{"Tidak ada pesanan di halaman ini."}
                        a href=(&first_page) {"Kembali ke halaman pertama"}
                    } @else {
                        p{@if tab.is_empty() {"Belum ada pesanan."} @else {"Belum ada pesanan dengan status ini."}}
                        @if tab.is_empty() {a href="/kategori" {"Lihat koleksi"}}
                    }
                }
            }
            @for order in orders {
                @let id = s(&order["id"]);
                @let first_item = s(&order["firstItem"]);
                @let item_count = n(&order["itemCount"]);
                article.order-card {
                    div.order-heading {small{(id)} span.order-status{(status_label(s(&order["status"])))}}
                    @if !first_item.is_empty() {
                        p {b{(first_item)} @if item_count > 1 {" dan " (item_count-1) " variasi lain"}}
                    }
                    div.order-heading {
                        strong{(money(n(&order["total"])))}
                        a href=(format!("/orders/{id}")) aria-label=(format!("Lihat detail pesanan {id}")) {"Lihat detail"}
                    }
                }
            }
            @if !previous.is_empty() || !next.is_empty() {
                nav aria-label="Halaman pesanan" {
                    @if !previous.is_empty() {
                        a rel="prev" href=(format!("{first_page}{delimiter}before={previous}")) {"Sebelumnya"}
                    }
                    @if !next.is_empty() {
                        a rel="next" href=(format!("{first_page}{delimiter}after={next}")) {"Berikutnya"}
                    }
                }
            }
        }
    }
}

fn shipping_label(shipping: &V) -> &'static str {
    match s(&shipping["provider_status"]) {
        "on_hold" => "Pengiriman tertunda",
        "courier_not_found" => "Kurir belum tersedia",
        "return_in_transit" => "Paket dalam perjalanan kembali ke pengirim",
        "returned" => "Paket kembali ke pengirim",
        "rejected" | "disposed" => "Pengiriman tidak dapat dilanjutkan",
        "dropping_off" => "Kurir sedang mengantar paket",
        _ => match s(&shipping["status"]) {
            "pending" => "Menunggu persiapan",
            "ready_to_ship" => "Siap dikirim",
            "picked_up" => "Diambil kurir",
            "in_transit" => "Dalam perjalanan",
            "delivered" => "Paket tiba",
            "cancelled" => "Pengiriman dibatalkan",
            _ => "Status pengiriman belum tersedia",
        },
    }
}

pub(super) fn return_status(status: &str) -> &str {
    match status {
        "submitted" => "Retur menunggu peninjauan",
        "approved" => "Pengajuan retur disetujui",
        "declined" => "Pengajuan retur ditolak",
        "return_shipped" => "Resi pengembalian tercatat",
        "received" => "Paket retur diterima",
        "inspected" => "Pemeriksaan retur selesai",
        "inspection_review" => "Pemeriksaan retur perlu peninjauan",
        "refund_drafted" => "Tindak lanjut refund sedang diproses",
        "refund_processing" => "Refund sedang diproses",
        "refunded" => "Refund sudah dikirim",
        "closed_no_refund" => "Retur ditutup tanpa refund",
        _ => "Status retur belum tersedia",
    }
}

pub(super) fn return_delivery_details(request: &V) -> Markup {
    let shipping = &request["return_shipping"];
    html! {
        @if !s(&shipping["waybill"]).is_empty() {
            h3{"Pengiriman balik"}
            p{(s(&shipping["courier"]))" · Resi "(s(&shipping["waybill"]))}
        }
        @if !s(&request["inspection_note"]).is_empty() {
            h3{"Hasil pemeriksaan"}
            p{(s(&request["inspection_note"]))}
        }
        @if !s(&request["resolution_note"]).is_empty() {
            h3{"Tindak lanjut"}
            p{(s(&request["resolution_note"]))}
        }
    }
}

fn buyer_return(id: &str, order: &V) -> Markup {
    let request = &order["return_request"];
    let status = s(&request["status"]);
    html! {
        @if !status.is_empty() {
            article.return-details {
                h2{"Retur"}
                p.order-status{(return_status(status))}
                @if !s(&request["decision_note"]).is_empty() {
                    p{(s(&request["decision_note"]))}
                }
                (return_delivery_details(request))
                @if status=="approved" {
                    form.return-form {
                        (hidden("op","shipReturn")) (hidden("id",id))
                        label{"Kurir pengembalian" input name="courier" required maxlength="60";}
                        label{"Nomor resi pengembalian" input name="waybill" required maxlength="128";}
                        button{"Simpan resi pengembalian"}
                    }
                }
            }
        } @else if order["payment"]["status"]=="paid" && order["status"]!="cancelled"
            && (order["status"]=="completed" || order["shipping"]["status"]=="delivered") {
            details.return-details {
                summary{"Ajukan retur"}
                form.return-form {
                    (hidden("op","submitReturn")) (hidden("id",id))
                    label{"Alasan pengajuan" textarea name="reason" required maxlength="1000" rows="4"{}}
                    button{"Kirim pengajuan retur"}
                }
            }
        }
    }
}

fn buyer_detail(id: &str, order: &V) -> Markup {
    let status = s(&order["status"]);
    let shipping = &order["shipping"];
    let address = &shipping["address"];
    let financials = &order["financials"];
    let step = STEPS.iter().position(|item| item.0 == status);
    let waybill = s(&shipping["waybill_number"]);
    let location = ["detail", "district", "city", "province", "postalCode"]
        .iter()
        .map(|key| s(&address[*key]))
        .filter(|value| !value.is_empty())
        .collect::<Vec<_>>()
        .join(", ");
    html! {
        section.orders-page {
            a href="/orders" {"Kembali ke pesanan"}
            h1 {"Detail pesanan"}
            div.order-heading {small{(id)} span.order-status{(status_label(status))}}
            article {
                div.order-heading {
                    h2{"Pelacakan pesanan"}
                    a href=(format!("/orders/{id}")) {"Muat ulang"}
                }
                @if let Some(current) = step {
                    ol.order-timeline {
                        @for (index,(_,label)) in STEPS.iter().enumerate() {
                            li class=[(index<=current).then_some("reached")]
                               aria-current=[(index==current).then_some("step")] {(*label)}
                        }
                    }
                }
                @if status!="cancelled" || !waybill.is_empty() {
                    p{(shipping_label(shipping))}
                    @if !s(&shipping["courier"]).is_empty() {
                        p{(s(&shipping["courier"]))" "(s(&shipping["courier_service"]))}
                    }
                    @if !waybill.is_empty() {
                        div.order-heading{span{"Nomor resi"} code{(waybill)}}
                    } @else {small{"Nomor resi belum tersedia."}}
                }
            }
            @if !location.is_empty() {
                article {h2{"Alamat pengiriman"} b{(s(&shipping["customer_name"]))}
                    p{(s(&shipping["phone"]))} p{(location)}
                }
            }
            h2{"Rincian belanja"}
            (lines(&order["items"],false))
            article.order-cost {
                div.order-heading {span{"Ongkir"} span{(money(n(&financials["shipping_fee"])))}}
                @if n(&financials["discount"]) > 0 {
                    div.order-heading {span{"Diskon voucher"} span{"-"(money(n(&financials["discount"])))}}
                }
                div.order-heading {b{"Total"} strong{(money(n(&financials["total"])))}}
            }
            (buyer_return(id, order))
            @if can_pay(order) {
                @if s(&order["payment"]["snap_token"]).starts_with("MOCK-") {
                    p{"Pembayaran simulasi sedang menunggu konfirmasi."}
                } @else {(action("retry",id,"Lanjutkan pembayaran"))}
            }
            @if status=="completed" {
                @for item in rows(&order["items"]) {
                    form {
                        (hidden("op","review")) (hidden("id",id)) (hidden("product",s(&item["productId"])))
                        b{(s(&item["name"]))}
                        label{"Bintang" input type="number" name="rating" min="1" max="5" required;}
                        label{"Ulasan" input name="text" required;}
                        button{"Kirim ulasan"}
                    }
                }
            } @else if shipping["status"]=="delivered" && matches!(status,"paid" | "processing" | "shipped") {
                (action("complete",id,"Pesanan diterima"))
            }
        }
    }
}
