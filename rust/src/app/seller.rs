use super::*;
pub(super) async fn vouchers(edit: bool, d: &V) -> R<Markup> {
    if edit && d["op"] == "voucher" {
        let code = s(&d["code"]).trim().to_uppercase();
        if code.is_empty() || code.contains('/') {
            return Err("Kode tidak valid".into());
        }
        let value = num(&d["discountValue"])?;
        if d["discountType"] == "percentage" && value > 100 {
            return Err("Maksimum 100%".into());
        }
        api("save",&format!("vouchers/{code}"),json!({"code":code,"discountType":d["discountType"],"discountValue":value,"minSpend":num(&d["minSpend"])?,"maxDiscount":num(&d["maxDiscount"])?,"isActive":d["active"]=="on","expiresAt":now()+num(&d["days"])?.min(3650)*86400000,"createdAt":now()})).await?;
    }
    let all = list("vouchers").await?;
    Ok(
        html! {h2{"Voucher toko"}@for v in rows(&all){@if edit||(v["isActive"]==true&&n(&v["expiresAt"])>now()){article{b{(s(&v["code"]))}" · "(if v["discountType"]=="fixed"{money(n(&v["discountValue"]))}else{format!("{}%",n(&v["discountValue"]))})" · Min. "(money(n(&v["minSpend"])))}}}
        @if edit{form{(hidden("op","voucher"))(field("code","Kode baru atau yang akan diganti",&V::Null))select name="discountType"{option value="fixed"{"Rupiah"}option value="percentage"{"Persen"}}
        @for(k,l)in [("discountValue","Diskon"),("minSpend","Minimal belanja"),("maxDiscount","Batas diskon (0 tanpa batas)"),("days","Masa aktif (hari)")]{(field(k,l,&json!(0)))}label{input type="checkbox" name="active" checked;"Aktif"}button{"Simpan voucher"}}}},
    )
}
pub(super) async fn editor(id: &str, d: &V, role: &str, uid: &str) -> R<Markup> {
    if id.is_empty() {
        let all = list("products").await?;
        return Ok(
            html! {a.btn href="/seller/products/new"{"Tambah produk"}@for p in rows(&all){article{a href=(format!("/seller/products/{}/edit",s(&p["id"]))){(s(&p["name"]))" · "(money(n(&p["price"])))}}}},
        );
    }
    let create = id == "new";
    let key = if create { now().to_string() } else { id.into() };
    let path = format!("products/{key}");
    let p = get(&path).await?;
    if d["op"] == "product" {
        let mut variants = vec![];
        let mut seen = std::collections::HashSet::new();
        for line in s(&d["variants"]).lines() {
            let parts = line.split('|').map(str::trim).collect::<Vec<_>>();
            let [sku, size, color, stock] = parts.as_slice() else {
                return Err("Format varian salah".into());
            };
            if sku.is_empty() || !seen.insert(*sku) {
                return Err("SKU harus unik".into());
            }
            let old = rows(&p["variants"]).iter().find(|x| x["sku"] == *sku);
            let reserved = old.map_or(0, |x| n(&x["reserved"]));
            let stock = num(&json!(stock))?;
            if stock < reserved {
                return Err("Stok sudah dipesan".into());
            }
            variants.push(
                json!({"sku":sku,"size":size,"color":color,"stock":stock,"reserved":reserved}),
            );
        }
        if variants.is_empty()
            || rows(&p["variants"])
                .iter()
                .any(|v| n(&v["reserved"]) > 0 && !seen.contains(s(&v["sku"])))
        {
            return Err("Periksa stok dan reservasi".into());
        }
        let mut patch = json!({"id":key,"name":d["name"],"description":d["description"],"category":d["category"],"slug":slug(s(&d["name"])),"price":num(&d["price"])?,"weight_grams":num(&d["weight_grams"])?,"images":s(&d["images"]).lines().collect::<Vec<_>>(),"variants":variants,"isActive":d["active"]=="on"});
        if create {
            patch["soldCount"] = json!(0);
            patch["createdAt"] = json!(now())
        }
        let before: V = serde_json::from_str(s(&d["before"])).map_err(|_| "Data berubah")?;
        let cost = if role == "owner" {
            Some(num(&d["hpp"])?)
        } else {
            None
        };
        compare(&path, "variants", &before, patch).await?;
        if let Some(hpp) = cost {
            api(
                "save",
                &format!("{path}/costs/current"),
                json!({"base_hpp":hpp,"updatedBy":uid}),
            )
            .await?;
        }
        return go("/seller/products");
    }
    let variants = rows(&p["variants"])
        .iter()
        .map(|v| {
            format!(
                "{}|{}|{}|{}",
                s(&v["sku"]),
                s(&v["size"]),
                s(&v["color"]),
                n(&v["stock"])
            )
        })
        .collect::<Vec<_>>()
        .join("\n");
    Ok(
        html! {h2{"Produk"}form{(hidden("op","product"))(hidden("before",&p["variants"].to_string()))
        @for(k,l)in [("name","Nama"),("description","Deskripsi"),("category","Kategori"),("price","Harga"),("weight_grams","Berat (g)")]{(field(k,l,&p[k]))}
        @if role=="owner"{@let cost=get(&format!("{path}/costs/current")).await?;(field("hpp","HPP",&cost["base_hpp"]))}
        label{"URL foto per baris" textarea name="images" required{(rows(&p["images"]).iter().map(s).collect::<Vec<_>>().join("\n"))}}
        label{"SKU|Ukuran|Warna|Stok per baris" textarea name="variants" required{(variants)}}
        label{input type="checkbox" name="active" checked[create||p["isActive"]==true];"Aktif"}button{"Simpan"}}},
    )
}

pub(super) async fn center(id: &str, sub: &str, d: &V, role: &str, uid: &str) -> R<Markup> {
    let panel = match id {
        "orders" => orders(true, sub, d).await?,
        "returns" => returns::staff_returns(sub, d, role == "owner").await?,
        "products" => editor(sub, d, role, uid).await?,
        "vouchers" => vouchers(true, d).await?,
        "users" if role == "owner" => {
            let users = list("users").await?;
            html! {@for u in rows(&users){form{(s(&u["email"]))(hidden("op","role"))(hidden("id",s(&u["id"])))select name="role"{@for r in ["customer","warehouse_manager","owner"]{option selected[u["role"]==r]{(r)}}}button{"Simpan"}}}}
        }
        _ => {
            let date: String = js_sys::Date::new_0().to_iso_string().into();
            let day = &date[..10];
            let stats = get(&format!("daily_stats/{day}")).await?;
            html! {h2{(day)" UTC"}p{"GMV "(money(n(&stats["gmv"])))" · "(n(&stats["orders_count"]))" pesanan"}@if role=="owner"{@let fin=get(&format!("daily_stats_financials/{day}")).await?;p{"Laba "(money(n(&fin["net_profit"])))}}}
        }
    };
    Ok(
        html! {h1{"Seller Center"}nav{@for tab in ["dashboard","products","orders","returns","vouchers","users"]{@if tab!="users"||role=="owner"{a href=(format!("/seller/{tab}")){(if tab=="returns" {"Retur"}else{tab})}}}}(panel)},
    )
}
