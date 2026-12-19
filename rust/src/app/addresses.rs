use super::*;

pub(super) async fn save(profile: &str, input: &V, local: bool) -> R<String> {
    let before = get(profile).await?["addresses"].clone();
    let mut book = rows(&before).to_vec();
    let id = crate::addresses::change(&mut book, input, &now().to_string(), local)?;
    compare(profile, "addresses", &before, json!({"addresses":book})).await?;
    Ok(id)
}

pub(super) fn form(a: &V, local: bool, checkout: bool, voucher: &str) -> Markup {
    let edit = a["id"].is_string();
    html! {form.address-form{
        (hidden("op","address"))
        (hidden("voucher",voucher))
        @if edit{(hidden("id",s(&a["id"])))(hidden("before",&a.to_string()))}
        label{"Label alamat" input name="label" required maxlength="40" placeholder="Rumah atau kantor" value=(s(&a["label"]));}
        label{"Nama penerima" input name="recipientName" required autocomplete="name" maxlength="100" value=(s(&a["recipientName"]));}
        label{"Nomor telepon" input name="phone" type="tel" required autocomplete="tel" pattern="[+]?([0-9]{9,15})" placeholder="08…" value=(s(&a["phone"]));}
        label{"Provinsi" input name="province" required autocomplete="address-level1" value=(s(&a["province"]));}
        label{"Kota atau kabupaten" input name="city" required autocomplete="address-level2" value=(s(&a["city"]));}
        label{"Kecamatan" input name="district" required autocomplete="address-level3" value=(s(&a["district"]));}
        label{"Kode pos" input name="postalCode" required inputmode="numeric" autocomplete="postal-code" pattern="[0-9]{5}" maxlength="5" value=(s(&a["postalCode"]));}
        @if !local{(field("district_id","ID wilayah Biteship",&a["district_id"]))}
        label.wide{"Alamat lengkap" textarea required name="detail" rows="3" maxlength="300" autocomplete="street-address" placeholder="Jalan, nomor rumah, RT/RW, dan patokan"{(s(&a["detail"]))}}
        @if a["isDefault"]!=true{label.wide{input type="checkbox" name="primary";"Jadikan alamat utama"}}
        button.wide{(if checkout{"Simpan dan gunakan"}else{"Simpan alamat"})}
    }}
}

pub(super) fn book(addresses: &V, local: bool) -> Markup {
    html! {section.address-book{
        h1{"Alamat pengiriman"}
        @if rows(addresses).is_empty(){p{"Belum ada alamat tersimpan."}}
        @for a in rows(addresses){
            article.address-card{
                div.address-title{b{(s(&a["label"]))}@if a["isDefault"]==true{span{"Utama"}}}
                p{(s(&a["recipientName"]))" · "(s(&a["phone"]))}
                p{(s(&a["detail"]))br;(s(&a["district"]))", "(s(&a["city"]))", "(s(&a["province"]))" "(s(&a["postalCode"]))}
                details{summary{"Ubah alamat"}(form(a,local,false,""))}
                form.book-actions{
                    (hidden("id",s(&a["id"])))(hidden("before",&a.to_string()))
                    @if a["isDefault"]!=true{button name="op" value="defaultAddress"{"Jadikan utama"}}
                    details{summary{"Hapus"}p{"Hapus alamat ini dari akun?"}button name="op" value="removeAddress"{"Ya, hapus"}}
                }
            }
        }
        details.new-address open[rows(addresses).is_empty()]{summary{"+ Tambah alamat"}(form(&V::Null,local,false,""))}
    }}
}
