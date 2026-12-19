mod server;
use axum::{
    Router,
    http::{HeaderValue, header},
    middleware,
    response::Response,
    routing::{get, post},
};
use server::{State, catalog, sessions};
use tower_http::services::{ServeDir, ServeFile};

#[tokio::main]
async fn main() {
    // SSR and the browser bundle share one Firebase target.
    let config = std::fs::read_to_string("public/pkg/runtime.json")
        .expect("Run node bundle.cjs from rust first");
    let cfg: serde_json::Value = serde_json::from_str(&config).expect("runtime.json");
    let local = cfg["local"].as_bool().expect("runtime local flag");
    let project = cfg["project"].as_str().expect("project ID");
    assert!(
        !project.is_empty()
            && project
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-'),
        "Invalid project ID"
    );

    let mut app = Router::new()
        .route("/", get(catalog::page))
        .route("/search", get(catalog::page))
        .route("/product/{id}", get(server::product::detail))
        .route("/kategori", get(catalog::page))
        .route("/kategori/{category}", get(catalog::page));
    if local {
        app = app
            .route(
                "/api/session",
                post(sessions::login)
                    .delete(sessions::logout)
                    .get(sessions::identity),
            )
            .route("/seller", get(sessions::seller))
            .route("/seller/{*rest}", get(sessions::seller));
    }
    let app = app.with_state(State::new(project, local));
    let app = app
        .fallback_service(
            ServeDir::new("public")
                .precompressed_gzip()
                .fallback(ServeFile::new("public/index.html")),
        )
        .layer(middleware::map_response(vary_static_encoding));
    let address: std::net::SocketAddr = std::env::var("ZARQA_LISTEN_ADDR")
        .unwrap_or_else(|_| "127.0.0.1:3100".into())
        .parse()
        .expect("ZARQA_LISTEN_ADDR must be an IP address and port");
    assert!(
        !local || address.ip().is_loopback(),
        "Emulator may only listen locally"
    );
    let listener = tokio::net::TcpListener::bind(address).await.unwrap();
    println!("ZARQA http://{}", listener.local_addr().unwrap());
    axum::serve(listener, app).await.unwrap();
}

async fn vary_static_encoding(mut response: Response) -> Response {
    let compressible = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|kind| kind == "application/wasm" || kind.contains("javascript"));
    if compressible {
        response
            .headers_mut()
            .append(header::VARY, HeaderValue::from_static("Accept-Encoding"));
    }
    response
}
