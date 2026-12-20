//! Loopback Auth emulator only. Production still uses Firebase SDK authentication.
use super::State;
use axum::{
    Json,
    extract::State as App,
    http::{HeaderMap, StatusCode as Code, header},
    response::{Html, IntoResponse, Redirect, Response},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::{Duration, Instant};
use uuid::Uuid;

const TTL: u64 = 900;
#[derive(Clone)]
pub(super) struct Session {
    token: String,
    created: Instant,
}
#[derive(Serialize)]
pub struct Identity {
    uid: String,
    role: String,
}
#[derive(Deserialize)]
pub struct Login {
    #[serde(rename = "idToken")]
    token: String,
}

fn key(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(header::COOKIE)?
        .to_str()
        .ok()?
        .split(';')
        .find_map(|c| c.trim().strip_prefix("zarqa_session="))
}
fn same_origin(headers: &HeaderMap) -> Result<(), Code> {
    if matches!(
        headers.get(header::ORIGIN).and_then(|h| h.to_str().ok()),
        Some("http://127.0.0.1:3100" | "http://localhost:3100")
    ) {
        Ok(())
    } else {
        Err(Code::FORBIDDEN)
    }
}
fn zarqa_role(claims: &Value) -> &str {
    claims["zarqa_role"].as_str().unwrap_or("customer")
}
async fn lookup(state: &State, token: &str) -> Result<Identity, Code> {
    if token.is_empty() || token.len() > 8192 {
        return Err(Code::UNAUTHORIZED);
    }
    let data = state
        .post(
            "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:lookup?key=demo-key"
                .into(),
            json!({"idToken":token}),
        )
        .await?;
    let user = &data["users"][0];
    if user["disabled"] == true {
        return Err(Code::UNAUTHORIZED);
    }
    let uid = user["localId"].as_str().ok_or(Code::UNAUTHORIZED)?.into();
    let claims: Value =
        serde_json::from_str(user["customAttributes"].as_str().unwrap_or("{}")).unwrap_or_default();
    Ok(Identity {
        uid,
        role: zarqa_role(&claims).into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_zarqa_claim_grants_staff_role() {
        assert_eq!(zarqa_role(&json!({"role": "owner"})), "customer");
        assert_eq!(
            zarqa_role(&json!({"zarqa_role": "warehouse_manager"})),
            "warehouse_manager"
        );
        assert_eq!(zarqa_role(&json!({"zarqa_role": "owner"})), "owner");
    }
}
pub async fn login(
    App(state): App<State>,
    headers: HeaderMap,
    Json(payload): Json<Login>,
) -> Result<Response, Code> {
    same_origin(&headers)?;
    let identity = lookup(&state, &payload.token).await?;
    let id = Uuid::new_v4().to_string();
    let mut sessions = state.sessions.lock().unwrap();
    sessions.retain(|_, s| s.created.elapsed() < Duration::from_secs(TTL));
    if let Some(old) = key(&headers) {
        sessions.remove(old);
    }
    if sessions.len() >= 1024 {
        return Err(Code::SERVICE_UNAVAILABLE);
    }
    sessions.insert(
        id.clone(),
        Session {
            token: payload.token,
            created: Instant::now(),
        },
    );
    Ok((
        [
            (
                header::SET_COOKIE,
                format!("zarqa_session={id}; Path=/; HttpOnly; SameSite=Lax; Max-Age={TTL}"),
            ),
            (header::CACHE_CONTROL, "no-store".into()),
        ],
        Json(identity),
    )
        .into_response())
}
pub async fn logout(App(state): App<State>, headers: HeaderMap) -> Result<Response, Code> {
    same_origin(&headers)?;
    if let Some(id) = key(&headers) {
        state.sessions.lock().unwrap().remove(id);
    }
    Ok((
        [(
            header::SET_COOKIE,
            "zarqa_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
        )],
        Code::NO_CONTENT,
    )
        .into_response())
}
async fn current(state: &State, headers: &HeaderMap) -> Result<Identity, Code> {
    let id = key(headers).ok_or(Code::UNAUTHORIZED)?;
    let session = state
        .sessions
        .lock()
        .unwrap()
        .get(id)
        .cloned()
        .ok_or(Code::UNAUTHORIZED)?;
    if session.created.elapsed() >= Duration::from_secs(TTL) {
        state.sessions.lock().unwrap().remove(id);
        return Err(Code::UNAUTHORIZED);
    }
    lookup(state, &session.token).await
}
pub async fn identity(App(state): App<State>, headers: HeaderMap) -> Result<Response, Code> {
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(current(&state, &headers).await?),
    )
        .into_response())
}
pub async fn seller(App(state): App<State>, headers: HeaderMap, uri: axum::http::Uri) -> Response {
    let user = match current(&state, &headers).await {
        Ok(user) => user,
        Err(Code::UNAUTHORIZED) => return Redirect::to("/login").into_response(),
        Err(code) => return code.into_response(),
    };
    let section = uri.path().trim_matches('/').split('/').nth(1);
    let warehouse = user.role == "warehouse_manager"
        && matches!(
            section,
            None | Some("dashboard" | "products" | "orders" | "returns" | "vouchers")
        );
    if user.role != "owner" && !warehouse {
        return (Code::FORBIDDEN, "Khusus staf yang berwenang").into_response();
    }
    (
        [(header::CACHE_CONTROL, "no-store")],
        Html(include_str!("../../public/index.html")),
    )
        .into_response()
}
