pub mod catalog;
pub mod product;
pub mod sessions;
use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use hyper_rustls::{HttpsConnector, HttpsConnectorBuilder};
use hyper_util::{
    client::legacy::{Client, connect::HttpConnector},
    rt::TokioExecutor,
};
use serde_json::Value;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::Duration,
};

#[derive(Clone)]
pub struct State {
    project: String,
    database: String,
    client: Client<HttpsConnector<HttpConnector>, Body>,
    local: bool,
    sessions: Arc<Mutex<HashMap<String, sessions::Session>>>,
}
impl State {
    pub fn new(project: &str, database: &str, local: bool) -> Self {
        #[allow(
            deprecated,
            reason = "Use the Ring TLS provider for the Windows toolchain"
        )]
        let provider = rustls::crypto::ring::default_provider();
        let builder = HttpsConnectorBuilder::new()
            .with_provider_and_webpki_roots(provider)
            .expect("supported TLS protocol configuration");
        let connector = if local {
            builder.https_or_http().enable_http1().build()
        } else {
            builder.https_only().enable_http1().build()
        };
        Self {
            project: project.into(),
            database: database.into(),
            client: Client::builder(TokioExecutor::new()).build(connector),
            local,
            sessions: Default::default(),
        }
    }

    fn documents_path(&self) -> String {
        format!(
            "projects/{}/databases/{}/documents",
            self.project, self.database
        )
    }

    fn catalog_url(&self, product_id: Option<&str>) -> String {
        let origin = if self.local {
            "http://127.0.0.1:8080"
        } else {
            "https://firestore.googleapis.com"
        };
        let documents = self.documents_path();
        match product_id {
            Some(id) => format!("{origin}/v1/{documents}/products/{id}:runQuery"),
            None => format!("{origin}/v1/{documents}:runQuery"),
        }
    }

    async fn catalog_query(
        &self,
        product_id: Option<&str>,
        query: Value,
    ) -> Result<Value, StatusCode> {
        // Public queries intentionally carry no service account or user credentials.
        self.post(self.catalog_url(product_id), query).await
    }

    async fn post(&self, url: String, body: Value) -> Result<Value, StatusCode> {
        let unavailable = StatusCode::SERVICE_UNAVAILABLE;
        tokio::time::timeout(Duration::from_secs(6), async {
            let request = Request::post(url)
                .header("Content-Type", "application/json")
                .body(Body::from(body.to_string()))
                .map_err(|_| unavailable)?;
            let res = self
                .client
                .request(request)
                .await
                .map_err(|_| unavailable)?;
            if !res.status().is_success() {
                return Err(if res.status().is_client_error() {
                    StatusCode::UNAUTHORIZED
                } else {
                    unavailable
                });
            }
            let bytes = to_bytes(Body::new(res.into_body()), 4 * 1024 * 1024)
                .await
                .map_err(|_| unavailable)?;
            serde_json::from_slice(&bytes).map_err(|_| unavailable)
        })
        .await
        .map_err(|_| StatusCode::GATEWAY_TIMEOUT)?
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn catalog_origins_follow_runtime() {
        let emulator = State::new("demo-zarqa", "(default)", true);
        assert_eq!(
            emulator.catalog_url(None),
            "http://127.0.0.1:8080/v1/projects/demo-zarqa/databases/(default)/documents:runQuery"
        );
        let live = State::new("zarqa-erp-system", "zarqa-staging", false);
        assert_eq!(
            live.catalog_url(Some("product-1")),
            "https://firestore.googleapis.com/v1/projects/zarqa-erp-system/databases/zarqa-staging/documents/products/product-1:runQuery"
        );
    }
}
