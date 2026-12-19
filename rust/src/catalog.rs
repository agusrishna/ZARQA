//! Public fields only. The very same view renders on Axum and hydrates in the browser.
use crate::{money, slug};
use leptos::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Product {
    pub id: String,
    pub name: String,
    pub category: String,
    pub image: String,
    pub price: i64,
    pub original: Option<i64>,
    pub sold: i64,
    pub rating: Option<f64>,
    pub available: bool,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Catalog {
    pub items: Vec<Product>,
    pub query: String,
    pub category: String,
    pub next: Option<String>,
    pub detail: Option<crate::detail::Detail>,
    pub home: bool,
    pub order: String,
    pub ready: bool,
}
impl Product {
    pub fn matches(&self, needle: &str, category: &str) -> bool {
        (category.is_empty() || slug(&self.category) == category)
            && (self.name.to_lowercase().contains(needle)
                || self.category.to_lowercase().contains(needle))
    }
}
impl Catalog {
    pub fn title(&self) -> String {
        if !self.query.is_empty() {
            format!("Hasil untuk “{}”", self.query)
        } else if !self.category.is_empty() {
            self.items
                .iter()
                .find(|p| slug(&p.category) == self.category)
                .map(|p| p.category.clone())
                .unwrap_or_else(|| self.category.replace('-', " "))
        } else {
            "Koleksi ZARQA".into()
        }
    }
    fn matching(&self, order: &str, ready: bool) -> Vec<Product> {
        let needle = self.query.trim().to_lowercase();
        let mut items: Vec<_> = self
            .items
            .iter()
            .filter(|p| (!ready || p.available) && p.matches(&needle, &self.category))
            .cloned()
            .collect();
        match order {
            "low" => items.sort_by_key(|p| p.price),
            "high" => items.sort_by_key(|p| std::cmp::Reverse(p.price)),
            "sold" => items.sort_by_key(|p| std::cmp::Reverse(p.sold)),
            _ => {}
        }
        items
    }
}

#[component]
fn ProductCard(item: Product) -> impl IntoView {
    let price = money(item.price);
    let old = item.original.filter(|&v| v > item.price);
    let discount = old.map(|v| {
        format!(
            "−{}%",
            (i128::from(v) - i128::from(item.price)) * 100 / i128::from(v)
        )
    });
    let rating = item
        .rating
        .filter(|r| *r > 0.0)
        .map(|r| format!("★ {r:.1}"));
    let stock = if item.available {
        None
    } else {
        Some("Stok habis")
    };
    view! {
        <a class="card" href=format!("/product/{}",item.id)>
            <div class="cover">
                <img loading="lazy" width="400" height="400" src=item.image alt=item.name.clone()/>
                {discount.map(|text|view!{<span class="discount">{text}</span>})}
                {stock.map(|text|view!{<span class="out">{text}</span>})}
            </div>
            <div class="copy">
                <small>{item.category}</small>
                <h3>{item.name}</h3>
                <strong>{price}</strong>
                {old.map(|v|view!{<del>{money(v)}</del>})}
                <div class="meta"><span>{rating}</span><span>{format!("{} terjual",item.sold)}</span></div>
            </div>
        </a>
    }
}

#[component]
pub fn Storefront(data: Catalog) -> impl IntoView {
    let categories = data
        .items
        .iter()
        .map(|p| p.category.clone())
        .collect::<BTreeSet<_>>();
    let title = data.title();
    let query = data.query.clone();
    let active = data.category.clone();
    let next = data.next.clone();
    let order = RwSignal::new(data.order.clone());
    let ready = RwSignal::new(data.ready);
    #[cfg(target_arch = "wasm32")]
    if data.detail.is_none() {
        Effect::new(move |_| {
            let location = window().location();
            if let Ok(params) =
                web_sys::UrlSearchParams::new_with_str(&location.search().unwrap_or_default())
            {
                if ready.get() {
                    params.set("ready", "1")
                } else {
                    params.delete("ready")
                }
                let value = order.get();
                if value.is_empty() {
                    params.delete("order")
                } else {
                    params.set("order", &value)
                }
                let search: String = params.to_string().into();
                let mut url = location.pathname().unwrap_or_default();
                if !search.is_empty() {
                    url.push('?');
                    url.push_str(&search)
                }
                if let Ok(history) = window().history() {
                    let _ = history.replace_state_with_url(
                        &history.state().unwrap_or_default(),
                        "",
                        Some(&url),
                    );
                }
            }
        });
    }
    let detail = data.detail.clone();
    let is_product = detail.is_some();
    let home = data.home;
    let hero = data
        .items
        .iter()
        .filter(|v| v.available)
        .min_by_key(|v| v.price)
        .cloned();
    let initial_ready = data.ready;
    let initial_order = data.order.clone();
    let items = move || data.matching(&order.get(), ready.get());
    view! {
      <div class="store" class:product-view=is_product>
        <header>
          <a class="logo" href="/">"ZARQA"</a>
          <form action="/search" method="get" role="search">
            <input name="q" aria-label="Cari produk" placeholder="Cari koleksi" value=query/>
            <button type="submit">"Cari"</button>
          </form>
          <nav aria-label="Menu utama">
            <a href="/kategori">"Kategori"</a><a href="/wishlist">"Favorit"</a>
            <a href="/cart">"Keranjang"</a><a href="/orders">"Pesanan"</a><a href="/profile">"Akun"</a>
          </nav>
        </header>
        <main>
          {if let Some(data)=detail{
             view!{<crate::detail::ProductPage data/>}.into_any()
          }else{view!{<div class="collection">
          {hero.filter(|_|home).map(|p|view!{
            <a class="feature" href=format!("/product/{}",p.id)>
              <div><small>"ZARQA   /   DAILY WEAR"</small>
              <h2>{p.name}</h2><span>{money(p.price)}</span>
              <b>"Lihat produk →"</b></div>
              <img src=p.image alt=""/>
            </a>
          })}
          <nav class="categories" aria-label="Kategori produk">
            <a class:current=active.is_empty() href="/">"Semua"</a>
            {categories.into_iter().map(|name|{
              let key=slug(&name);
              view!{<a class:current=key==active href=format!("/kategori/{key}")>{name}</a>}
            }).collect_view()}
          </nav>
          <div class="toolbar">
            <h1>{title}</h1>
            <label><input type="checkbox" checked=initial_ready on:change=move|ev|ready.set(event_target_checked(&ev))/>"Stok tersedia"</label>
            <select aria-label="Urutkan produk" on:change=move|ev|order.set(event_target_value(&ev))>
              <option value="">"Urutkan"</option><option value="sold" selected=initial_order=="sold">"Terlaris"</option>
              <option value="low" selected=initial_order=="low">"Harga terendah"</option><option value="high" selected=initial_order=="high">"Harga tertinggi"</option>
            </select>
          </div>
          <section class="grid" aria-live="polite">
            {move||{
                let visible=items();
                if visible.is_empty(){
                    view!{<div class="empty"><h2>"Produk belum ditemukan"</h2><a href="/">"Lihat semua produk"</a></div>}.into_any()
                }else{
                    visible.into_iter().map(|item|view!{<ProductCard item/>}).collect_view().into_any()
                }
            }}
          </section>
          {next.map(|url|view!{<p class="more">"Filter dan urutan berlaku untuk halaman ini. "<a class="btn" href=url>"Berikutnya"</a></p>})}
          </div>}.into_any()}}
        </main>
      </div>
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub fn render(data: Catalog) -> String {
    let owner = Owner::new();
    owner.with(|| view! {<Storefront data/>}.to_html())
}

#[cfg(target_arch = "wasm32")]
pub fn hydrate() -> bool {
    use wasm_bindgen::JsCast;
    let Some(root) = document().get_element_by_id("catalog") else {
        return false;
    };
    if let Some(data) = document()
        .get_element_by_id("catalog-data")
        .and_then(|e| e.text_content())
        .and_then(|s| serde_json::from_str::<Catalog>(&s).ok())
    {
        leptos::mount::hydrate_from(root.unchecked_into(), move || view! {<Storefront data/>})
            .forget();
    }
    true
}
