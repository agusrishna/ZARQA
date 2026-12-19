use super::*;
pub(super) async fn item(id: &str, sku: &str, qty: i64) -> R<V> {
    let p = get(&format!("products/{id}")).await?;
    let v = rows(&p["variants"])
        .iter()
        .find(|v| v["sku"] == sku)
        .ok_or("Pilih varian")?;
    if p["isActive"] != true || qty < 1 || qty > n(&v["stock"]) - n(&v["reserved"]) {
        return Err("Stok tidak tersedia".into());
    }
    Ok(
        json!({"productId":id,"sku":sku,"quantity":qty,"name":p["name"],"price":p["price"],"image":p["images"][0],"size":v["size"],"color":v["color"],"selected":true}),
    )
}
pub(super) async fn checkout(
    it: V,
    addresses: &V,
    d: &V,
    cart: &str,
    direct: bool,
    local: bool,
) -> R<Markup> {
    let items = selected(&it);
    if items.is_empty() {
        return Err("Pilih produk di keranjang dulu.".into());
    }
    let mut fresh = vec![];
    for i in &items {
        fresh.push(item(s(&i["productId"]), s(&i["sku"]), n(&i["quantity"])).await?)
    }
    let subtotal: i64 = fresh
        .iter()
        .map(|i| n(&i["quantity"]) * n(&i["price"]))
        .sum();
    let snapshot = json!(fresh).to_string();
    let address = rows(addresses)
        .iter()
        .find(|a| a["id"] == d["address"])
        .or_else(|| rows(addresses).iter().find(|a| a["isDefault"] == true))
        .or_else(|| rows(addresses).first());
    let Some(a) = address else {
        return Ok(html! {section.first-address{
            h1{"Checkout"}(lines(&json!(fresh),false))
            h2{"Alamat pengiriman"}(addresses::form(&V::Null,local,true,""))
        }});
    };
    let district = &a["district_id"];
    let rates = api(
        "call",
        "calculate_shipping",
        json!({"items":items,"destination_district_id":district}),
    )
    .await?;
    let code = s(&d["voucher"]).trim().to_uppercase();
    let mut discount = 0;
    if !code.is_empty() {
        let v = get(&format!("vouchers/{code}")).await?;
        if v["isActive"] != true || n(&v["expiresAt"]) < now() || subtotal < n(&v["minSpend"]) {
            return Err("Voucher tidak berlaku untuk pesanan ini".into());
        }
        discount = n(&v["discountValue"]);
        if v["discountType"] == "percentage" {
            discount = subtotal * discount / 100;
            if n(&v["maxDiscount"]) > 0 {
                discount = discount.min(n(&v["maxDiscount"]))
            }
        }
        discount = discount.min(subtotal);
    }
    let couriers = rows(&rates["couriers"]);
    let rate = couriers
        .iter()
        .find(|r| r.to_string() == s(&d["rate"]))
        .or_else(|| couriers.first())
        .ok_or("Pengiriman tidak tersedia")?;
    let total = subtotal + n(&rate["price"]) - discount;
    let quote = json!([snapshot, a, rate, code, total]).to_string();
    if d["op"] == "pay" && d["quote"] == quote && d["rate"] == rate.to_string() {
        let result=api("call","checkout_payment",json!({"items":items,"shipping":{"address":a,"phone":a["phone"],"customer_name":a["recipientName"],"district_id":district},"courier":rate,"destination_district_id":district,"voucherCode":code,"expectedTotal":total})).await?;
        if !direct {
            let rest = rows(&it)
                .iter()
                .filter(|i| i["selected"] == false)
                .collect::<Vec<_>>();
            let _ = compare(cart, "items", &it, json!({"items":rest})).await;
        }
        let _ = api("pay", s(&result["snap_token"]), V::Null).await;
        return go(&format!("/orders/{}", s(&result["orderId"])));
    }
    Ok(html! {h1{"Checkout"}(lines(&json!(fresh),false))
    details.new-address{summary{"+ Tambah alamat pengiriman"}(addresses::form(&V::Null,local,true,&code))}
    form.checkout-form{(hidden("quote",&quote))
    label{"Alamat pengiriman" select name="address"{@for x in rows(addresses){option value=(s(&x["id"])) selected[x==a]{(s(&x["label"]))" · "(s(&x["recipientName"]))" · "(s(&x["district"]))}}}}
    div.destination{b{(s(&a["recipientName"]))" · "(s(&a["phone"]))}br;(s(&a["detail"]))", "(s(&a["district"]))", "(s(&a["city"]))", "(s(&a["province"]))" "(s(&a["postalCode"]))}
    label{"Opsi pengiriman" select name="rate"{@for r in couriers{option value=(r.to_string()) selected[r==rate]{(s(&r["courier_name"]))" "(s(&r["courier_service_name"]))" · "(s(&r["duration"]))" · "(money(n(&r["price"])))}}}}
    label{"Voucher" input name="voucher" value=(code);}button name="op" value="refresh"{"Hitung ulang"}
    article.breakdown{
        div{"Subtotal produk" span{(money(subtotal))}}
        div{"Ongkos kirim" span{(money(n(&rate["price"])))}}
        @if discount>0{div{"Voucher" span{"−"(money(discount))}}}
        div{"Total pembayaran" strong{(money(total))}}
    }
    @if d["op"]=="pay"{p{"Pilihan atau harga berubah. Periksa total dan konfirmasi lagi."}}
    button name="op" value="pay"{"Buat pesanan · Midtrans"}}})
}
