use super::{
    State,
    catalog::{document, int, product, valid_id},
};
use axum::{
    extract::{Path, State as App},
    http::StatusCode,
    response::{Html, IntoResponse, Response},
};
use serde_json::{Value, json};
use zarqa::{
    catalog::Catalog,
    detail::{Detail, Variant},
};

pub(super) fn photo(url: &str) -> Option<String> {
    if let Some(seed) = url
        .strip_prefix("https://picsum.photos/seed/")
        .and_then(|s| s.strip_suffix("/600/800"))
    {
        if matches!(
            seed,
            "kaos-polos-combed-30s"
                | "kemeja-flanel-premium"
                | "celana-chino-slimfit"
                | "jaket-bomber-denim"
                | "hoodie-oversize-fleece"
                | "kemeja-batik-modern"
                | "celana-jogger-training"
                | "polo-shirt-pique"
                | "sweater-rajut-katun"
                | "jaket-parasut-waterproof"
        ) {
            return Some(format!("/pkg/{seed}.svg"));
        }
    }
    url.starts_with("https://").then(|| url.to_owned())
}

fn list(v: &Value) -> &[Value] {
    v["arrayValue"]["values"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default()
}
pub async fn detail(App(state): App<State>, Path(id): Path<String>) -> Response {
    if !valid_id(&id) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let base = state.documents_path();
    let query = json!({"structuredQuery":{"from":[{"collectionId":"products"}],
        "where":{"fieldFilter":{"field":{"fieldPath":"__name__"},"op":"EQUAL","value":{"referenceValue":format!("{base}/products/{id}")}}},"limit":1}});
    let Ok(result) = state.catalog_query(None, query).await else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    let doc = &result[0]["document"];
    let Some(item) = product(doc) else {
        return (
            StatusCode::NOT_FOUND,
            Html("<main>Produk tidak tersedia. <a href='/'>Kembali ke katalog</a></main>"),
        )
            .into_response();
    };
    let f = &doc["fields"];
    let description = f["description"]["stringValue"]
        .as_str()
        .unwrap_or_default()
        .to_string();
    let guide = f["sizeGuide"]["stringValue"]
        .as_str()
        .filter(|v| !v.trim().is_empty())
        .map(str::to_owned);
    let mut photos: Vec<_> = list(&f["images"])
        .iter()
        .filter_map(|v| photo(v["stringValue"].as_str()?))
        .take(12)
        .collect();
    if photos.is_empty() {
        photos.push(item.image.clone())
    }
    if photos.len() == 1 && photos[0].starts_with("/pkg/") {
        photos.push(photos[0].replace(".svg", "-back.svg"))
    }
    let variants = list(&f["variants"])
        .iter()
        .filter_map(|v| {
            let m = &v["mapValue"]["fields"];
            Some(Variant {
                sku: m["sku"]["stringValue"].as_str()?.into(),
                color: m["color"]["stringValue"].as_str()?.into(),
                size: m["size"]["stringValue"].as_str()?.into(),
                left: (int(&m["stock"])? - int(&m["reserved"]).unwrap_or(0)).max(0),
            })
        })
        .collect();
    let query = json!({"structuredQuery":{"from":[{"collectionId":"reviews"}],"orderBy":[{"field":{"fieldPath":"createdAt"},"direction":"DESCENDING"}],"limit":10}});
    let Ok(entries) = state.catalog_query(Some(&id), query).await else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    let reviews = entries
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|v| {
            let review = &v["document"]["fields"];
            Some((
                int(&review["rating"])?,
                review["text"]["stringValue"].as_str()?.into(),
            ))
        })
        .collect();
    Html(document(Catalog {
        detail: Some(Detail {
            item,
            description,
            photos,
            variants,
            reviews,
            guide,
        }),
        ..Default::default()
    }))
    .into_response()
}
