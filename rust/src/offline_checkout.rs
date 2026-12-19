//! Exercise the actual WASM address/checkout modules with in-memory SDK boundaries.
use super::*;
use std::cell::RefCell;
type R<T> = Result<T, String>;
mod addresses {
    include!("app/addresses.rs");
}
mod checkout {
    include!("app/checkout.rs");
}

mod orders {
    include!("app/orders.rs");

    #[test]
    fn history_preserves_query_order_and_filter_in_links() {
        let page = json!({
            "items":[{"id":"NEW-ORDER","status":"shipped"},{"id":"OLD-ORDER","status":"paid"}],
            "previous":"head","next":"tail"
        });
        let markup = buyer_list(&page, "shipping", true).into_string();
        assert!(
            markup.find("/orders/NEW-ORDER").unwrap() < markup.find("/orders/OLD-ORDER").unwrap()
        );
        assert!(markup.contains("/orders?status=shipping&amp;before=head"));
        assert!(markup.contains("/orders?status=shipping&amp;after=tail"));
    }

    #[test]
    fn bulk_label_ids_are_bounded_valid_and_unique() {
        assert_eq!(
            label_ids(["B-2", "A_1", "B-2"]).unwrap(),
            vec!["B-2", "A_1"]
        );
        assert!(label_ids(["../order"]).is_err());
        assert!(label_ids(std::iter::empty()).is_err());
        assert!(label_ids(["DUPLICATE"; 21]).is_err());
        let twenty: Vec<_> = (0..20).map(|i| format!("ORDER-{i}")).collect();
        assert_eq!(
            label_ids(twenty.iter().map(String::as_str)).unwrap().len(),
            20
        );
    }

    #[test]
    fn tracking_uses_saved_status_and_resi() {
        let mut order = json!({
            "status":"shipped",
            "shipping":{"status":"in_transit","courier":"JNE","waybill_number":"TEST-123"}
        });
        let markup = buyer_detail("ORDER", &order).into_string();
        assert!(markup.contains("aria-current=\"step\">Dikirim"));
        assert!(markup.contains("TEST-123"));
        assert!(markup.contains("Dalam perjalanan"));
        assert!(!markup.contains("Pesanan diterima"));
        order["shipping"]["status"] = json!("delivered");
        assert!(
            buyer_detail("ORDER", &order)
                .into_string()
                .contains("Pesanan diterima")
        );
        order["status"] = json!("cancelled");
        assert!(
            !buyer_detail("ORDER", &order)
                .into_string()
                .contains("Pesanan diterima")
        );
    }

    #[tokio::test]
    async fn customer_history_queries_own_orders() {
        let markup = orders(false, "", &json!({})).await.unwrap().into_string();
        assert!(markup.contains("Belum ada pesanan."));
    }
}

fn encode(value: &str) -> String {
    value.to_owned()
}

fn action(op: &str, id: &str, label: &str) -> Markup {
    html! {form{(hidden("op",op))(hidden("id",id))button{(label)}}}
}

thread_local! {
    static PROFILE:RefCell<V>=RefCell::new(json!({"addresses":[]}));
    static PAYMENTS:RefCell<Vec<V>>=const{RefCell::new(Vec::new())};
    static CART:RefCell<V>=const{RefCell::new(V::Null)};
}
fn now() -> i64 {
    123456
}
fn go(path: &str) -> R<Markup> {
    Ok(html! {(path)})
}
async fn get(path: &str) -> R<V> {
    match path {
        "users/demo" => Ok(PROFILE.with(|p| p.borrow().clone())),
        "products/test" => Ok(
            json!({"name":"Kaos","price":65000,"isActive":true,"images":[],
            "variants":[{"sku":"A","size":"M","color":"Hitam","stock":4,"reserved":0}]}),
        ),
        _ => panic!("Unexpected read {path}"),
    }
}
async fn compare(path: &str, key: &str, before: &V, patch: V) -> R<()> {
    match path {
        "users/demo" => PROFILE.with(|p| {
            assert_eq!(&p.borrow()[key], before);
            p.replace(patch);
        }),
        "carts/demo" => CART.with(|p| {
            p.replace(patch);
        }),
        _ => panic!("Unexpected update {path}"),
    }
    Ok(())
}
fn rate(price: i64) -> V {
    json!({"price":price,"courier_name":"Demo","courier_code":"sim","courier_service_code":"reg"})
}
async fn api(op: &str, path: &str, data: V) -> R<V> {
    match (op, path) {
        ("buyer_orders", "") => {
            assert_eq!(data, json!({"status":"","after":"","before":""}));
            Ok(json!({"items":[]}))
        }
        ("call", "calculate_shipping") => {
            let price = match s(&data["destination_district_id"]) {
                "LOCAL-01234-taman" => 15000,
                "LOCAL-56789-kebun" => 13000,
                _ => panic!("Unexpected destination"),
            };
            Ok(json!({"couriers":[rate(price)]}))
        }
        ("call", "checkout_payment") => {
            PAYMENTS.with(|p| p.borrow_mut().push(data));
            Ok(json!({"orderId":"DEMO","snap_token":"mock"}))
        }
        ("pay", "mock") => Ok(V::Null),
        _ => panic!("Unexpected call {op} {path}"),
    }
}

fn draft() -> V {
    json!({"op":"address","label":"Rumah","recipientName":"Demo","phone":"08123456789","province":"Provinsi Uji","city":"Kota Uji","district":"Taman","postalCode":"01234","detail":"Jalan Uji 1"})
}
fn items() -> V {
    json!([{"productId":"test","sku":"A","quantity":2,"selected":true},
                     {"productId":"other","sku":"B","quantity":1,"selected":false}])
}

async fn render(input: V, direct: bool) -> String {
    let profile = get("users/demo").await.unwrap();
    checkout::checkout(
        items(),
        &profile["addresses"],
        &input,
        "carts/demo",
        direct,
        true,
    )
    .await
    .unwrap()
    .into_string()
}
fn quote(html: &str) -> String {
    html.split_once("name=\"quote\" value=\"")
        .unwrap()
        .1
        .split_once('"')
        .unwrap()
        .0
        .replace("&quot;", "\"")
        .replace("&amp;", "&")
}

#[tokio::test]
async fn address_book_and_stale_edits() {
    let saved = addresses::save("users/demo", &draft(), true).await.unwrap();
    let a = get("users/demo").await.unwrap()["addresses"][0].clone();
    let mut edit = draft();
    edit["id"] = json!(saved);
    edit["before"] = json!(a.to_string());
    edit["detail"] = json!("Jalan Uji 2");
    addresses::save("users/demo", &edit, true).await.unwrap();
    assert!(addresses::save("users/demo", &edit, true).await.is_err());
    let data = get("users/demo").await.unwrap();
    let html = addresses::book(&data["addresses"], true).into_string();
    assert!(html.contains("Jalan Uji 2") && html.contains("Utama"));
    let remove = json!({"op":"removeAddress","id":saved,"before":data["addresses"][0].to_string()});
    addresses::save("users/demo", &remove, true).await.unwrap();
    assert_eq!(get("users/demo").await.unwrap()["addresses"], json!([]));
}

async fn checkout_flow(direct: bool) {
    let empty = render(json!({}), direct).await;
    assert!(empty.contains("Simpan dan gunakan") && !empty.contains("name=\"district_id\""));
    let id = addresses::save("users/demo", &draft(), true).await.unwrap();
    let first = render(json!({"address":id}), direct).await;
    assert!(first.contains("Rp145.000") && first.contains("Jalan Uji 1"));
    let mut other = draft();
    other["district"] = json!("Kebun");
    other["postalCode"] = json!("56789");
    other["detail"] = json!("Alamat kedua");
    let mut book = get("users/demo").await.unwrap()["addresses"]
        .as_array()
        .unwrap()
        .clone();
    let second = crate::addresses::change(&mut book, &other, "two", true).unwrap();
    PROFILE.with(|p| p.borrow_mut()["addresses"] = json!(book));
    let mut pay =
        json!({"address":second,"op":"pay","quote":quote(&first),"rate":rate(15000).to_string()});
    let changed = render(pay.clone(), direct).await;
    assert!(
        changed.contains("Periksa total")
            && changed.contains("Rp143.000")
            && changed.contains("Alamat kedua")
    );
    PAYMENTS.with(|p| assert!(p.borrow().is_empty()));
    pay["quote"] = json!(quote(&changed));
    pay["rate"] = json!(rate(13000).to_string());
    assert_eq!(render(pay, direct).await, "/orders/DEMO");
    PAYMENTS.with(|p| {
        let p = p.borrow();
        assert_eq!(p.len(), 1);
        assert_eq!(p[0]["expectedTotal"], 143000);
        assert_eq!(
            p[0]["items"],
            json!([{"quantity":2,"sku":"A","productId":"test"}])
        );
        assert_eq!(p[0]["shipping"]["address"]["id"], "two");
    });
    CART.with(|cart| {
        if direct {
            assert!(cart.borrow().is_null())
        } else {
            assert_eq!(cart.borrow()["items"], json!([items()[1]]))
        }
    });
}
#[tokio::test]
async fn cart_address_change() {
    checkout_flow(false).await
}
#[tokio::test]
async fn direct_address_change() {
    checkout_flow(true).await
}
