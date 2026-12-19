//! Customer address book. A local destination is never a provider area ID.
use serde_json::{Value as V, json};
type Result<T> = std::result::Result<T, String>;

fn text<'a>(input: &'a V, key: &str) -> &'a str {
    input[key].as_str().unwrap_or("").trim()
}

pub fn change(book: &mut Vec<V>, input: &V, new_id: &str, local: bool) -> Result<String> {
    let op = text(input, "op");
    let id = text(input, "id");
    let index = book.iter().position(|a| a["id"] == id);
    if !id.is_empty() && index.is_none() {
        return Err("Alamat telah dihapus. Muat ulang halaman.".into());
    }
    if let Some(i) = index {
        if input["before"] != book[i].to_string() {
            return Err("Alamat sudah berubah. Muat ulang sebelum melanjutkan.".into());
        }
    }
    let mut primary = book
        .iter()
        .find(|a| a["isDefault"] == true)
        .map(|a| text(a, "id").to_owned())
        .unwrap_or_default();
    let selected = match op {
        "removeAddress" => {
            let i = index.ok_or("Alamat tidak ditemukan")?;
            book.remove(i);
            String::new()
        }
        "defaultAddress" if index.is_some() => {
            primary = id.to_owned();
            primary.clone()
        }
        "address" => {
            let mut a = json!({});
            for key in [
                "label",
                "recipientName",
                "phone",
                "province",
                "city",
                "district",
                "postalCode",
                "detail",
            ] {
                let value = text(input, key);
                if value.is_empty() || value.len() > 500 {
                    return Err("Lengkapi semua kolom alamat.".into());
                }
                a[key] = json!(value);
            }
            let phone = text(input, "phone");
            let digits = phone.strip_prefix('+').unwrap_or(phone);
            if !(9..=15).contains(&digits.len()) || !digits.bytes().all(|b| b.is_ascii_digit()) {
                return Err("Gunakan 9–15 digit untuk nomor telepon.".into());
            }
            let postal = text(input, "postalCode");
            if postal.len() != 5 || !postal.bytes().all(|b| b.is_ascii_digit()) {
                return Err("Kode pos harus berisi lima digit.".into());
            }
            let unchanged = index.map(|i| &book[i]).filter(|old| {
                ["province", "city", "district", "postalCode"]
                    .iter()
                    .all(|k| old[*k] == a[*k])
            });
            let area = if local {
                unchanged
                    .map(|old| text(old, "district_id"))
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned)
                    .unwrap_or_else(|| {
                        format!("LOCAL-{postal}-{}", crate::slug(text(input, "district")))
                    })
            } else {
                let real = text(input, "district_id");
                if real.is_empty() || real.starts_with("LOCAL-") {
                    return Err("Pilih wilayah pengiriman yang valid.".into());
                }
                real.to_owned()
            };
            let target = if id.is_empty() { new_id } else { id };
            a["district_id"] = json!(area);
            a["id"] = json!(target);
            if input["primary"] == "on" || book.is_empty() {
                primary = target.to_owned()
            }
            if let Some(i) = index {
                book[i] = a
            } else {
                book.push(a)
            }
            target.to_owned()
        }
        _ => return Err("Tindakan alamat tidak valid.".into()),
    };
    let chosen = book.iter().position(|a| a["id"] == primary).unwrap_or(0);
    for (i, a) in book.iter_mut().enumerate() {
        a["isDefault"] = json!(i == chosen)
    }
    Ok(selected)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn draft() -> V {
        json!({"op":"address","label":"Rumah","recipientName":"Pengguna Demo","phone":"081234567890","province":"Provinsi Uji","city":"Kota Uji","district":"Taman","postalCode":"01234","detail":"Jalan Contoh 1"})
    }
    #[test]
    fn lifecycle() {
        let mut book = vec![];
        change(&mut book, &draft(), "one", true).unwrap();
        assert_eq!(book[0]["district_id"], "LOCAL-01234-taman");
        change(&mut book, &draft(), "two", true).unwrap();
        let mut op = json!({"op":"defaultAddress","id":"two","before":book[1].to_string()});
        change(&mut book, &op, "", true).unwrap();
        assert!(book[1]["isDefault"] == true && book[0]["isDefault"] == false);
        assert!(change(&mut book, &op, "", true).is_err());
        op = json!({"op":"removeAddress","id":"two","before":book[1].to_string()});
        change(&mut book, &op, "", true).unwrap();
        assert_eq!(book[0]["isDefault"], true);
    }
    #[test]
    fn validation() {
        let mut book = vec![];
        let mut a = draft();
        assert!(change(&mut book, &a, "x", false).is_err());
        a["district_id"] = json!("LOCAL-01234-test");
        assert!(change(&mut book, &a, "x", false).is_err());
        for (k, v) in [("phone", "123"), ("postalCode", "1A234"), ("detail", "  ")] {
            let mut invalid = draft();
            invalid[k] = json!(v);
            assert!(change(&mut book, &invalid, "x", true).is_err());
        }
        assert!(book.is_empty())
    }
}
