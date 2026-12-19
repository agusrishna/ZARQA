use super::State;
use super::product::photo;
use axum::{
    extract::{OriginalUri, Query, State as App},
    http::StatusCode,
    response::{Html, IntoResponse, Response},
};
use maud::{DOCTYPE, PreEscaped, html};
use serde::Deserialize;
use serde_json::{Value, json};
use zarqa::catalog::{Catalog, Product, render};

const PAGE: usize = 48;
#[derive(Deserialize, Default)]
pub struct Params {
    #[serde(default)]
    q: String,
    after: Option<String>,
    order: Option<String>,
    ready: Option<String>,
}
pub(super) fn valid_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 256
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
}
pub(super) fn int(v: &Value) -> Option<i64> {
    v["integerValue"].as_str()?.parse().ok()
}
pub(super) fn product(doc: &Value) -> Option<Product> {
    let id = doc["name"].as_str()?.rsplit('/').next()?;
    let f = &doc["fields"];
    if !valid_id(id) || f["isActive"]["booleanValue"] != true {
        return None;
    }
    let price = int(&f["price"])?;
    if price <= 0 {
        return None;
    }
    let available = f["variants"]["arrayValue"]["values"]
        .as_array()
        .is_some_and(|variants| {
            variants.iter().any(|v| {
                let fields = &v["mapValue"]["fields"];
                int(&fields["stock"]).unwrap_or(0) > int(&fields["reserved"]).unwrap_or(0)
            })
        });
    let url = f["images"]["arrayValue"]["values"][0]["stringValue"]
        .as_str()
        .unwrap_or("");
    let image = photo(url).unwrap_or_else(|| "/placeholder.svg".into());
    Some(Product {
        id: id.into(),
        name: f["name"]["stringValue"].as_str()?.into(),
        category: f["category"]["stringValue"].as_str()?.into(),
        image: image.into(),
        price,
        original: int(&f["compareAtPrice"]),
        sold: int(&f["soldCount"]).unwrap_or(0),
        rating: f["ratingAvg"]["doubleValue"]
            .as_f64()
            .or_else(|| int(&f["ratingAvg"]).map(|v| v as f64)),
        available,
    })
}

pub(super) fn document(data: Catalog) -> String {
    let title = format!(
        "{} · ZARQA Fashion",
        data.detail
            .as_ref()
            .map(|d| d.item.name.clone())
            .unwrap_or_else(|| data.title())
    );
    let is_detail = data.detail.is_some();
    // Escape the HTML raw-text end tag before embedding the public JSON snapshot.
    let snapshot = serde_json::to_string(&data)
        .unwrap()
        .replace('<', "\\u003c");
    let markup = render(data);
    html!{(DOCTYPE)html lang="id"{
        head{meta charset="utf-8";
            script{(PreEscaped("document.addEventListener('error',e=>{if(e.target instanceof HTMLImageElement && !e.target.src.endsWith('/placeholder.svg'))e.target.src='/placeholder.svg'},true)"))}meta name="viewport" content="width=device-width, initial-scale=1";
            title{(title)}meta name="description" content="Temukan koleksi pakaian ZARQA, cek harga dan pilih ukuran yang tersedia.";
            link rel="stylesheet" href="/style.css";}
        body{div id="catalog"{(PreEscaped(markup))}
            @if is_detail{script src="/pkg/sdk.js" defer{}}
            script id="catalog-data" type="application/json"{(PreEscaped(snapshot))}
            script type="module"{(PreEscaped("import init from '/pkg/zarqa.js';init().then(()=>document.documentElement.dataset.hydrated='yes')"))}
        }
    }}.into_string()
}
pub async fn page(
    App(state): App<State>,
    OriginalUri(uri): OriginalUri,
    Query(params): Query<Params>,
) -> Response {
    let category = uri.path().strip_prefix("/kategori/").unwrap_or("");
    if params.q.len() > 256 || params.after.as_deref().is_some_and(|x| !valid_id(x)) {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let base = state.documents_path();
    let fields = [
        "isActive",
        "price",
        "name",
        "category",
        "images",
        "compareAtPrice",
        "soldCount",
        "ratingAvg",
        "variants",
    ];
    let mut query = json!({
        "select":{"fields":fields.map(|field|json!({"fieldPath":field}))},
        "from":[{"collectionId":"products"}],
        "where":{"fieldFilter":{"field":{"fieldPath":"isActive"},"op":"EQUAL","value":{"booleanValue":true}}},
        "orderBy":[{"field":{"fieldPath":"__name__"},"direction":"ASCENDING"}],
        "limit":PAGE+1
    });
    let mut after = params.after.clone();
    let mut items = Vec::new();
    let mut next = None;
    let needle = params.q.trim().to_lowercase();
    let encoded: String = params.q.bytes().map(|b| format!("%{b:02X}")).collect();
    // Bound work for sparse substring searches until an indexed search service is available.
    for _ in 0..8 {
        if let Some(id) = after.as_ref() {
            query["startAt"] = json!({"values":[{"referenceValue":format!("{base}/products/{id}")}],"before":false});
        }
        let response = state
            .catalog_query(None, json!({"structuredQuery":query}))
            .await;
        let Ok(Value::Array(entries)) = response else {
            return (
                StatusCode::SERVICE_UNAVAILABLE,
                Html("<main>Katalog belum tersedia. <a href='/'>Coba lagi</a></main>"),
            )
                .into_response();
        };
        let mut consumed = 0;
        for entry in entries.iter().take(PAGE) {
            consumed += 1;
            let doc = &entry["document"];
            if let Some(name) = doc["name"].as_str() {
                after = name
                    .rsplit('/')
                    .next()
                    .filter(|s| valid_id(s))
                    .map(str::to_owned);
            }
            if let Some(item) = product(doc) {
                if item.matches(&needle, category) {
                    items.push(item);
                    if items.len() == PAGE {
                        break;
                    }
                }
            }
        }
        next = after
            .as_ref()
            .filter(|_| entries.len() > consumed)
            .map(|id| format!("{}?q={encoded}&after={id}", uri.path()));
        if next.is_none() || items.len() == PAGE {
            break;
        }
    }
    Html(document(Catalog {
        items,
        query: params.q,
        category: category.into(),
        next,
        home: uri.path() == "/" && params.after.is_none(),
        detail: None,
        order: params
            .order
            .filter(|v| matches!(v.as_str(), "high" | "low" | "sold"))
            .unwrap_or_default(),
        ready: params.ready.as_deref() == Some("1"),
    }))
    .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_public_data() {
        let mut raw = json!({"name":"products/p","fields":{"name":{"stringValue":"</script><b>"}, "isActive":{"booleanValue":true},"price":{"integerValue":"90000"},"category":{"stringValue":"Baju"},"base_hpp":{"integerValue":"78901"}}});
        let page = document(Catalog {
            items: vec![product(&raw).unwrap()],
            ..Default::default()
        });
        assert!(
            page.contains("Rp90.000") && !page.contains("78901") && !page.contains("</script><b>")
        );
        raw["fields"]["isActive"]["booleanValue"] = json!(false);
        assert!(product(&raw).is_none());
    }
}
