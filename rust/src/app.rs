use super::*;
mod addresses;
mod checkout;
mod orders;
mod returns;
mod seller;
use checkout::{checkout, item};
use leptos::prelude::*;
use orders::orders;
use seller::vouchers;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::spawn_local;
type R<T> = Result<T, String>;
#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(catch,js_name=firebaseRpc)]
    async fn rpc(op: &str, path: &str, data: &str) -> Result<JsValue, JsValue>;
    #[wasm_bindgen(js_name=formValues)]
    fn values(form: JsValue) -> String;
    #[wasm_bindgen(js_name=watchOrderChanges)]
    fn watch_order_changes(callback: &js_sys::Function);
}
async fn api(op: &str, path: &str, data: V) -> R<V> {
    let v = rpc(op, path, &data.to_string()).await.map_err(|e| {
        js_sys::Reflect::get(&e, &"message".into())
            .ok()
            .and_then(|v| v.as_string())
            .unwrap_or("Gagal menghubungi Firebase".into())
    })?;
    if v.is_undefined() {
        return Ok(V::Null);
    }
    serde_wasm_bindgen::from_value(v).map_err(|e| e.to_string())
}
async fn get(p: &str) -> R<V> {
    api("get", p, V::Null).await
}
async fn list(p: &str) -> R<V> {
    api("list", p, V::Null).await
}
fn go(path: &str) -> R<Markup> {
    window()
        .location()
        .set_href(path)
        .map_err(|_| "Navigasi gagal")?;
    Ok(html! {"Memuat…"})
}
fn now() -> i64 {
    js_sys::Date::now() as i64
}
fn encode(t: &str) -> String {
    js_sys::encode_uri_component(t).into()
}
pub(crate) async fn page(d: V) -> R<Markup> {
    render_page(d, false).await
}
async fn render_page(d: V, refresh_order: bool) -> R<Markup> {
    let user = api("session", "", V::Null).await?;
    let local = user["local"] == true;
    let mut address_id = None;
    let mut shipment_notice = None;
    let mut label_pdf = None;
    let mut bulk_reply = V::Null;
    let uid = s(&user["uid"]);
    let role = s(&user["role"]);
    let loc = window().location();
    let path = loc.pathname().unwrap_or_default();
    let query = web_sys::UrlSearchParams::new_with_str(&loc.search().unwrap_or_default()).unwrap();
    let parts = path.trim_matches('/').split('/').collect::<Vec<_>>();
    let id = parts.get(1).copied().unwrap_or("");
    let op = s(&d["op"]);
    let key = s(&d["id"]);
    let profile = format!("users/{uid}");
    let cart = format!("carts/{uid}");
    let wish = format!("{profile}/wishlist");
    let seller = parts[0] == "seller";
    if uid.is_empty()
        && (!matches!(
            parts[0],
            "" | "login" | "register" | "kategori" | "search" | "product"
        ) || !matches!(op, "" | "login" | "register" | "search"))
    {
        if parts[0] == "product" {
            return go(&format!("/login?product={}", encode(id)));
        }
        return go("/login");
    }
    if seller && !staff(role) {
        return Err("Khusus staf".into());
    }
    match op {
        "login" | "register" | "logout" => {
            api(op, "", d.clone()).await?;
            if op != "logout" {
                let params =
                    web_sys::UrlSearchParams::new_with_str(&loc.search().unwrap_or_default())
                        .unwrap();
                if let Some(pid) = params.get("product").filter(|v| {
                    !v.is_empty()
                        && v.bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
                }) {
                    return go(&format!("/product/{pid}"));
                }
            }
            return go("/");
        }
        "search" => return go(&format!("/search?q={}", encode(s(&d["q"])))),
        "wish" => {
            let p = format!("{wish}/{key}");
            api(
                if get(&p).await? == json!({}) {
                    "save"
                } else {
                    "delete"
                },
                &p,
                json!({"createdAt":now()}),
            )
            .await?;
            return go("/wishlist");
        }
        "address" | "removeAddress" | "defaultAddress" => {
            address_id = Some(addresses::save(&profile, &d, local).await?);
        }
        "add" | "quantity" | "remove" => {
            let before = get(&cart).await?["items"].clone();
            let mut items = rows(&before).to_vec();
            let sku = s(&d["sku"]);
            let qty = if op == "remove" { 0 } else { num(&d["qty"])? };
            let old = items
                .iter()
                .find(|i| i["productId"] == key && i["sku"] == sku);
            let total = qty
                + if op == "add" {
                    old.map_or(0, |i| n(&i["quantity"]))
                } else {
                    0
                };
            items.retain(|i| i["productId"] != key || i["sku"] != sku);
            if total > 0 {
                let mut i = item(key, sku, total).await?;
                i["selected"] = json!(op == "add" || d["selected"] == "on");
                items.push(i)
            }
            compare(&cart, "items", &before, json!({"items":items})).await?;
            return go("/cart");
        }
        "buy" => {
            return go(&format!(
                "/checkout?product={}&sku={}&qty={}",
                encode(key),
                encode(s(&d["sku"])),
                num(&d["qty"])?
            ));
        }
        "complete" => {
            api("call", "complete_order", json!({"orderId":key})).await?;
        }
        "submitReturn" if parts[0] == "orders" && id == key => {
            api(
                "call",
                "submit_return_request",
                json!({"orderId":key,"reason":d["reason"]}),
            )
            .await?;
            return go(&format!("/orders/{}", encode(key)));
        }
        "shipReturn" if parts[0] == "orders" && id == key => {
            api(
                "call",
                "advance_return_request",
                json!({
                    "orderId":key,"action":"ship","courier":d["courier"],"waybill":d["waybill"],
                }),
            )
            .await?;
            return go(&format!("/orders/{}", encode(key)));
        }
        "receiveReturn" | "inspectReturn"
            if seller && id == "returns" && parts.get(2).copied() == Some(key) =>
        {
            let action = if op == "receiveReturn" {
                "receive"
            } else {
                "inspect"
            };
            api(
                "call",
                "advance_return_request",
                json!({
                    "orderId":key,"action":action,"result":d["result"],
                    "inspectionNote":d["inspectionNote"],
                }),
            )
            .await?;
            return go(&format!("/seller/returns/{}", encode(key)));
        }
        "returnInventory" if seller && id == "returns" && parts.get(2).copied() == Some(key) => {
            let mut items = Vec::new();
            if let Some(fields) = d.as_object() {
                for (name, value) in fields {
                    if let Some(index) = name.strip_prefix("qty_") {
                        let index = index.parse::<usize>().map_err(|_| "Barang tidak valid.")?;
                        let quantity = num(value)?;
                        if quantity > 0 {
                            items.push(json!({"index":index,"quantity":quantity}));
                        }
                    }
                }
            }
            api(
                "call",
                "record_return_inventory",
                json!({
                    "orderId":key, "action":d["disposition"], "items":items, "note":d["stockNote"],
                }),
            )
            .await?;
            return go(&format!("/seller/returns/{}", encode(key)));
        }
        "resolveReturn" if seller && id == "returns" && parts.get(2).copied() == Some(key) => {
            let action = s(&d["resolution"]);
            let mut request = json!({"orderId":key,"action":action,"note":d["note"]});
            if action == "draft" {
                request["amount"] = json!(num(&d["amount"])?);
            } else if action == "withdraw" {
                request["revision"] = json!(num(&d["revision"])?);
            }
            api("call", "resolve_return_request", request).await?;
            return go(&format!("/seller/returns/{}", encode(key)));
        }
        "reviewReturn" if seller && id == "returns" && parts.get(2).copied() == Some(key) => {
            api(
                "call",
                "review_return_request",
                json!({
                    "orderId":key,"decision":d["decision"],"decisionNote":d["decisionNote"],
                }),
            )
            .await?;
            return go(&format!("/seller/returns/{}", encode(key)));
        }
        "pickup" => {
            let r = api("call", "biteship_request_pickup", json!({"orderIds":[key]})).await?;
            match s(&r["issues"][0]["code"]) {
                "review" | "requesting" => return go(&format!("/seller/orders/{}", encode(key))),
                "not_ready" => return Err("Pesanan belum siap untuk pickup.".into()),
                "invalid_pickup_data" => {
                    return Err("Periksa konfigurasi gudang, layanan kurir, alamat, dan berat paket sebelum meminta pickup.".into());
                }
                _ if rows(&r["results"]).is_empty() => {
                    return Err("Status pickup belum tersedia. Cek kembali sebelum mencoba.".into());
                }
                _ => {}
            }
        }
        "bulkLabels" if seller && path.trim_end_matches('/') == "/seller/orders" => {
            let selected = orders::label_ids(rows(&d["orderIds"]).iter().map(s))?;
            return go(&format!(
                "/seller/orders/print-awb?ids={}",
                selected.join(",")
            ));
        }
        "startBulkLabels" if path.trim_end_matches('/') == "/seller/orders/print-awb" => {
            let batch = query.get("ids").unwrap_or_default();
            let selected = orders::label_ids(batch.split(','))?;
            let outcome = api(
                "call",
                "biteship_bulk_labels",
                json!({
                    "action":"start", "orderIds":selected, "paperSize":d["paperSize"],
                }),
            )
            .await?;
            let job = s(&outcome["jobId"]);
            let paper = s(&d["paperSize"]);
            let same_batch = query.get("job").as_deref() == Some(job)
                && query.get("paper").as_deref() == Some(paper);
            if orders::valid_bulk_job(job) && !same_batch {
                return go(&format!(
                    "/seller/orders/print-awb?ids={}&job={}&paper={}",
                    selected.join(","),
                    job,
                    encode(paper),
                ));
            }
            bulk_reply = outcome;
        }
        "checkBulkLabels" if path.trim_end_matches('/') == "/seller/orders/print-awb" => {
            if let Some(job) = query.get("job").filter(|id| orders::valid_bulk_job(id)) {
                let batch = query.get("ids").unwrap_or_default();
                let selected = orders::label_ids(batch.split(','))?;
                bulk_reply = api(
                    "call",
                    "biteship_bulk_labels",
                    json!({
                        "action":"check", "jobId":job, "orderIds":selected,
                    }),
                )
                .await?;
            }
        }
        "carrierLabel"
            if path.trim_end_matches('/') == "/seller/orders/print-awb"
                && query.get("ids").is_none()
                && query.get("id").as_deref() == Some(key) =>
        {
            let outcome = api(
                "call",
                "biteship_shipping_label",
                json!({
                    "orderId": key, "paperSize": d["paperSize"],
                }),
            )
            .await?;
            if outcome["mode"] == "preview" {
                shipment_notice = Some("Kiriman ini memakai label simulasi.");
            } else if outcome["mode"] == "pdf" {
                label_pdf = outcome["url"].as_str().map(str::to_owned);
            }
        }
        "syncShipment" if seller && id == "orders" && parts.get(2).copied() == Some(key) => {
            let outcome = api(
                "call",
                "biteship_reconcile_shipment",
                json!({"orderId": key}),
            )
            .await?;
            shipment_notice = Some(match s(&outcome["result"]) {
                "updated" => "Status pengiriman diperbarui.",
                "unchanged" => "Status pengiriman sudah sesuai dengan data kurir.",
                "cooldown" => "Status baru saja diperiksa. Tunggu 30 detik sebelum memeriksa lagi.",
                "not_linked" => "Pesanan belum memiliki ID kiriman.",
                "not_ready" => "Status kurir belum bisa diperiksa untuk pesanan ini.",
                "concurrent_update" => {
                    "Status berubah saat diperiksa. Pesanan menampilkan data terbaru."
                }
                _ => "Status pengiriman belum tersedia.",
            });
        }
        "role" => {
            api("call", "set_user_role", json!({"uid":key,"role":d["role"]})).await?;
        }
        "print" => {
            api("print", "", V::Null).await?;
        }
        "review" => {
            let p = s(&d["product"]);
            api("save",&format!("products/{p}/reviews/{key}_{p}"),json!({"id":format!("{key}_{p}"),"orderId":key,"userId":uid,"userName":get(&profile).await?["displayName"],"rating":num(&d["rating"])?,"text":d["text"],"createdAt":now()})).await?;
            return go(&format!("/product/{p}"));
        }
        _ => {}
    }
    let body = match parts[0] {
        "" | "kategori" | "search" | "wishlist" => {
            let w = if parts[0] == "wishlist" {
                Some(list(&wish).await?)
            } else {
                None
            };
            products(
                &list("products").await?,
                &query.get("q").unwrap_or_default(),
                id,
                w.as_ref(),
            )
        }
        "login" | "register" => {
            html! {h1{"Akun ZARQA"}form{(hidden("op",parts[0]))@if parts[0]=="register"{(field("displayName","Nama",&V::Null))}
            label{"Email" input type="email" name="email" required;}label{"Kata sandi" input type="password" name="password" minlength="6" required;}button{(if parts[0]=="login"{"Masuk"}else{"Daftar"})}}a href="/register"{"Buat akun"}}
        }
        "product" => {
            let p = get(&format!("products/{id}")).await?;
            if p["isActive"] != true {
                return Err("Produk tidak tersedia".into());
            }
            let reviews = list(&format!("products/{id}/reviews")).await?;
            html! {section.detail{div{@for image in rows(&p["images"]){img src=(s(image));}}div{h1{(s(&p["name"]))}strong{(money(n(&p["price"])))}p{(s(&p["description"]))}
            form{(hidden("id",id))select name="sku" required{option value=""{"Pilih variasi"}@for v in rows(&p["variants"]){@let left=n(&v["stock"])-n(&v["reserved"]);option value=(s(&v["sku"])) disabled[left<=0]{(s(&v["size"]))" / "(s(&v["color"]))" · "(left)" tersedia"}}}
            input name="qty" type="number" value="1" min="1" max="999" required;button name="op" value="add"{"Tambah ke keranjang"}button name="op" value="buy"{"Beli sekarang"}}
            (action("wish",id,"♡ Ubah favorit"))h2{"Ulasan"}@for r in rows(&reviews){p{(n(&r["rating"]))" ★ "(s(&r["text"]))}}}}}
        }
        "cart" => {
            let c = get(&cart).await?;
            let chosen = rows(&c["items"])
                .iter()
                .filter(|i| i["selected"] != false)
                .collect::<Vec<_>>();
            let total = chosen.iter().fold(0i64, |sum, i| {
                sum.saturating_add(n(&i["price"]).saturating_mul(n(&i["quantity"])))
            });
            html! {section.basket{h1{"Keranjang"}
                @if rows(&c["items"]).is_empty(){article.empty{h2{"Keranjang masih kosong"}a href="/"{"Lihat koleksi"}}}
                @else{
                    (lines(&c["items"],true))
                    article.cart-total{div{small{"Subtotal pilihan"}br;strong{(money(total))}}
                      @if !chosen.is_empty(){a.btn href="/checkout"{ "Checkout (" (chosen.len()) ")" }}
                      @else{span{"Pilih produk lalu simpan"}}
                    }
                }
            }}
        }
        "checkout" => {
            let direct = query.get("product");
            let it = if let Some(pid) = direct.as_ref() {
                json!([item(
                    pid,
                    &query.get("sku").unwrap_or_default(),
                    num(&json!(query.get("qty")))?
                )
                .await?])
            } else {
                get(&cart).await?["items"].clone()
            };
            let mut d = d;
            if let Some(saved) = address_id {
                d["address"] = json!(saved);
            }
            checkout(
                it,
                &get(&profile).await?["addresses"],
                &d,
                &cart,
                direct.is_some(),
                local,
            )
            .await?
        }
        "profile" if id == "addresses" => {
            let u = get(&profile).await?;
            addresses::book(&u["addresses"], local)
        }
        "profile" if id == "vouchers" => vouchers(false, &d).await?,
        "profile" => {
            html! {h1{(s(&user["email"]))}nav{a href="/profile/addresses"{"Alamat"}a href="/profile/vouchers"{"Voucher"}@if staff(role){a href="/seller/dashboard"{"Seller Center"}}}(action("logout","","Keluar"))}
        }
        "orders" => {
            let mut order_form = d.clone();
            for key in ["status", "after", "before"] {
                order_form[key] = json!(query.get(key).unwrap_or_default());
            }
            if refresh_order && !id.is_empty() {
                let snapshot = api("order_snapshot", "", V::Null).await?;
                orders::buyer_summary(id, &snapshot)
            } else {
                orders(false, id, &order_form).await?
            }
        }
        "seller" => {
            let mut seller_form = d;
            seller_form["preview_order"] = json!(query.get("id").unwrap_or_default());
            seller_form["batch_orders"] = json!(query.get("ids").unwrap_or_default());
            seller_form["bulk_job"] = json!(query.get("job").unwrap_or_default());
            seller_form["bulk_paper"] = json!(query.get("paper").unwrap_or_default());
            seller_form["bulk_reply"] = bulk_reply;
            for key in ["after", "before"] {
                seller_form[key] = json!(query.get(key).unwrap_or_default());
            }
            seller_form["official_label"] = json!(label_pdf);
            seller::center(
                id,
                parts.get(2).copied().unwrap_or(""),
                &seller_form,
                role,
                uid,
            )
            .await?
        }
        _ => html! {"Halaman tidak ditemukan"},
    };
    Ok(
        html! {header{a.logo href="/"{"ZARQA"}form{(hidden("op","search"))input name="q" placeholder="Cari koleksi" value=(query.get("q").unwrap_or_default());button{"Cari"}}nav{a href="/kategori"{"Kategori"}a href="/wishlist"{"Favorit"}a href="/cart"{"Keranjang"}a href="/orders"{"Pesanan"}a href="/profile"{"Akun"}}}main{@if let Some(message)=shipment_notice{p role="status"{(message)}}(body)}},
    )
}

fn num(v: &V) -> R<i64> {
    s(v).parse::<i64>()
        .ok()
        .filter(|n| (0..=9_000_000_000_000).contains(n))
        .ok_or("Angka tidak valid".into())
}
async fn compare(path: &str, key: &str, before: &V, patch: V) -> R<()> {
    api(
        "compare",
        path,
        json!({"key":key,"before":rows(before),"patch":patch}),
    )
    .await?;
    Ok(())
}
#[wasm_bindgen(start)]
pub fn start() {
    if crate::catalog::hydrate() {
        return;
    }
    leptos::mount::mount_to_body(|| {
        let content = RwSignal::new(String::new());
        let error = RwSignal::new(String::new());
        let busy = RwSignal::new(false);
        let run = move |data: V, refresh_order: bool| {
            if busy.get_untracked() {
                return;
            }
            busy.set(true);
            error.set(String::new());
            spawn_local(async move {
                match render_page(data, refresh_order).await {
                    Ok(m) => content.set(m.into_string()),
                    Err(msg) => error.set(msg),
                }
                busy.set(false);
            });
        };
        let path = window().location().pathname().unwrap_or_default();
        let buyer_order = path
            .trim_end_matches('/')
            .strip_prefix("/orders/")
            .is_some_and(|id| !id.is_empty() && !id.contains('/'));
        if buyer_order {
            let refresh = RwSignal::new(false);
            let callback = Closure::<dyn FnMut()>::new(move || refresh.set(true));
            watch_order_changes(callback.as_ref().unchecked_ref());
            // The SDK listener and callback share the lifetime of this document.
            callback.forget();
            Effect::new(move |_| {
                if !busy.get() && refresh.get() {
                    refresh.set(false);
                    run(json!({}), true);
                }
            });
        }
        run(json!({}), false);
        view! {<div class="notice" role="status">{move||if busy.get(){"Memuat…".into()}else{error.get()}}</div>
        <div class="shop" class:busy=move||busy.get() on:submit=move|e|{e.prevent_default();if let Ok(d)=serde_json::from_str(&values(e.into())){run(d, false)}} inner_html=move||content.get()></div>}
    })
}
