#[cfg(any(target_arch = "wasm32", test))]
mod addresses;
pub mod catalog;
pub mod detail;
#[cfg(any(target_arch = "wasm32", test))]
use maud::{Markup, html};
#[cfg(any(target_arch = "wasm32", test))]
use serde_json::{Value as V, json};
#[cfg(target_arch = "wasm32")]
mod app;
#[cfg(any(target_arch = "wasm32", test))]
fn s(v: &V) -> &str {
    v.as_str().unwrap_or("")
}
#[cfg(any(target_arch = "wasm32", test))]
fn n(v: &V) -> i64 {
    v.as_i64().unwrap_or_default()
}
#[cfg(any(target_arch = "wasm32", test))]
fn rows(v: &V) -> &[V] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}
fn money(v: i64) -> String {
    let digits = v.to_string();
    let mut out = String::from("Rp");
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            out.push('.')
        }
        out.push(c)
    }
    out
}
fn slug(name: &str) -> String {
    name.split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|x| !x.is_empty())
        .collect::<Vec<_>>()
        .join("-")
        .to_lowercase()
}
#[cfg(any(target_arch = "wasm32", test))]
fn staff(role: &str) -> bool {
    matches!(role, "owner" | "warehouse_manager")
}
#[cfg(any(target_arch = "wasm32", test))]
fn field(key: &str, label: &str, val: &V) -> Markup {
    html! {label{(label) input required name=(key) value=(if val.is_number(){val.to_string()}else{s(val).into()});}}
}
#[cfg(any(target_arch = "wasm32", test))]
fn hidden(k: &str, v: &str) -> Markup {
    html! {input type="hidden" name=(k) value=(v);}
}
#[cfg(target_arch = "wasm32")]
fn action(op: &str, id: &str, label: &str) -> Markup {
    html! {form{(hidden("op",op))(hidden("id",id))button{(label)}}}
}
#[cfg(any(target_arch = "wasm32", test))]
fn products(list: &V, q: &str, cat: &str, wish: Option<&V>) -> Markup {
    let categories = rows(list)
        .iter()
        .filter(|p| p["isActive"] == true)
        .map(|p| s(&p["category"]))
        .collect::<std::collections::BTreeSet<_>>();
    html! {h1{"Koleksi ZARQA"}nav{@for c in categories{a href=(format!("/kategori/{}",slug(c))){(c)}}}
    section.grid{@for p in rows(list){
    @let id=s(&p["id"]);
    @if p["isActive"]==true && (cat.is_empty()||slug(s(&p["category"]))==cat) && s(&p["name"]).to_lowercase().contains(&q.to_lowercase()) && wish.is_none_or(|w|rows(w).iter().any(|x|x["id"]==id)){
    a.card href=(format!("/product/{id}")){img src=(s(&p["images"][0])) alt=(s(&p["name"]));small{(s(&p["category"]))}h3{(s(&p["name"]))}strong{(money(n(&p["price"])))}}
    }}}}
}
#[cfg(any(target_arch = "wasm32", test))]
fn selected(items: &V) -> Vec<V> {
    rows(items)
        .iter()
        .filter(|i| i["selected"] != false && n(&i["quantity"]) > 0)
        .map(|i| json!({"productId":i["productId"],"sku":i["sku"],"quantity":i["quantity"]}))
        .collect()
}
#[cfg(any(target_arch = "wasm32", test))]
fn lines(items: &V, edit: bool) -> Markup {
    html! {@for i in rows(items){
        @let name=s(&i["name"]);
        @let url=s(&i["image"]);
        @let source=if url.starts_with("https://picsum.photos/seed/"){format!("/pkg/{}.svg",slug(name))}else{url.to_string()};
        @let amount=n(i.get("price").unwrap_or(&i["price_at_purchase"])).saturating_mul(n(&i["quantity"]));
        article.line-item{
            a href=(format!("/product/{}",s(&i["productId"]))) {img src=(detail::color_photo(&source,s(&i["color"]))) alt=(name);}
            div{
                b{(name)}
                p{(s(&i["color"]))" · "(s(&i["size"]))" × "(n(&i["quantity"]))}
                strong{(money(amount))}
            }
            @if edit{form{
                (hidden("id",s(&i["productId"])))(hidden("sku",s(&i["sku"])))
                label{input type="checkbox" name="selected" checked[i["selected"]!=false];" Pilih"}
                input type="number" min="1" max="999" aria-label="Jumlah" name="qty" value=(n(&i["quantity"])) required;
                button name="op" value="quantity"{"Simpan"}
                button.remove type="submit" formnovalidate name="op" value="remove"{"Hapus"}
            }}
        }
    }}
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn permissions() {
        assert!(staff("warehouse_manager") && staff("owner") && !staff("customer") && !staff(""))
    }
    #[test]
    fn selection() {
        assert_eq!(
            selected(
                &json!([{"selected":false,"quantity":1},{"quantity":2,"sku":"A","productId":"p","price":1}])
            ),
            vec![json!({"sku":"A","productId":"p","quantity":2})]
        )
    }
    #[test]
    fn catalog() {
        let p = json!([{"id":"1","name":"<Dress>","category":"Gaun Pesta","price":120000,"isActive":true},{"name":"Dress2","isActive":false}]);
        let v = products(&p, "dress", "gaun-pesta", None).into_string();
        assert!(v.contains("&lt;Dress&gt;") && v.contains("Rp120.000") && !v.contains("Dress2"));
        assert!(!products(&p, "", "lain", None).into_string().contains("Rp"))
    }
}

#[cfg(all(test, not(target_arch = "wasm32")))]
mod offline_checkout;
