use crate::{catalog::Product, money, slug};
use leptos::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Variant {
    pub sku: String,
    pub size: String,
    pub color: String,
    pub left: i64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Detail {
    pub item: Product,
    pub description: String,
    pub photos: Vec<String>,
    pub variants: Vec<Variant>,
    pub reviews: Vec<(i64, String)>,
    pub guide: Option<String>,
}

impl Detail {
    fn stock(&self, color: &str, size: &str) -> Option<&Variant> {
        self.variants
            .iter()
            .find(|v| v.color == color && v.size == size && v.left > 0)
    }
}

pub(crate) fn color_photo(url: &str, color: &str) -> String {
    let shade = slug(color);
    if url.starts_with("/pkg/")
        && url.ends_with(".svg")
        && matches!(
            shade.as_str(),
            "hitam" | "putih" | "navy" | "abu" | "coklat" | "biru" | "khaki" | "krem" | "merah"
        )
    {
        return format!("{}-{shade}.svg", url.trim_end_matches(".svg"));
    }
    url.to_owned()
}

#[component]
pub fn ProductPage(data: Detail) -> impl IntoView {
    let mut colors = Vec::new();
    let mut sizes = Vec::new();
    for v in &data.variants {
        if !colors.contains(&v.color) {
            colors.push(v.color.clone());
        }
        if !sizes.contains(&v.size) {
            sizes.push(v.size.clone());
        }
    }
    let color = RwSignal::new(
        data.variants
            .iter()
            .find(|v| v.left > 0)
            .map(|v| v.color.clone())
            .unwrap_or_default(),
    );
    let size = RwSignal::new(String::new());
    let qty = RwSignal::new(1i64);
    let photo = RwSignal::new(0usize);
    let busy = RwSignal::new(false);
    let message = RwSignal::new(String::new());
    let details = StoredValue::new(data.clone());
    let selected = move || details.with_value(|d| d.stock(&color.get(), &size.get()).cloned());
    let left = move || selected().map_or(0, |v| v.left);
    let submit = move |op: &'static str| {
        if busy.get_untracked() {
            return;
        }
        if op != "wish" && selected().is_none() {
            message.set("Pilih ukuran yang tersedia.".into());
            return;
        }
        #[cfg(target_arch = "wasm32")]
        {
            let d = serde_json::json!({"op":op,"id":details.with_value(|d|d.item.id.clone()),
                "sku":selected().map(|v|v.sku),"qty":qty.get_untracked().to_string()});
            busy.set(true);
            wasm_bindgen_futures::spawn_local(async move {
                if let Err(err) = crate::app::page(d).await {
                    message.set(err);
                    busy.set(false)
                }
            });
        }
    };
    let item = data.item;
    let price = item.price;
    let rating = item
        .rating
        .filter(|r| *r > 0.0)
        .map(|v| format!("★ {v:.1}"))
        .unwrap_or_else(|| "Belum dinilai".into());
    let guide=data.guide.unwrap_or_else(||if item.category=="Celana"{
        "Bentangkan celana yang pas, ukur lebar pinggang dan panjang dari pinggang ke ujung kaki. Tabel ukuran produk ini belum tersedia.".into()
    }else{
        "Bentangkan atasan yang pas. Ukur lebar dada dari ketiak ke ketiak dan panjang dari bahu ke ujung bawah. Tabel ukuran produk ini belum tersedia.".into()
    });
    view! {
      <section class="pdp">
        <div class="crumb"><a href="/">"Beranda"</a>" / "<a href=format!("/kategori/{}",slug(&item.category))>{item.category.clone()}</a></div>
        <div class="product-panel">
          <div class="gallery">
            <img class="main-photo" alt=item.name.clone() src=move||details.with_value(|d|color_photo(&d.photos[photo.get()],&color.get()))/>
            <div class="thumbs">{data.photos.into_iter().enumerate().map(|(i,url)|view!{
                <button aria-label=format!("Foto {}",i+1) aria-pressed=move||(photo.get()==i).to_string() on:click=move |_|photo.set(i)><img src=move||color_photo(&url,&color.get()) alt=""/></button>
            }).collect_view()}</div>
          </div>
          <div class="purchase">
            <h1>{item.name}</h1>
            <div class="summary">{rating}" · "{item.sold}" terjual"</div>
            <div class="price-panel"><strong>{money(price)}</strong>{item.original.filter(|&v|v>price).map(|v|view!{<del>{money(v)}</del>})}</div>
            <h2>"Warna · "{move||color.get()}</h2>
            <div class="options colors">{colors.into_iter().map(|name|{
                let active=name.clone();let opt=name.clone();
                let empty=!data.variants.iter().any(|v|v.color==name&&v.left>0);
                view!{<button disabled=empty aria-pressed=move||(color.get()==active).to_string()
                    on:click=move |_|{color.set(opt.clone());size.set(String::new());qty.set(1);message.set(String::new())}>{name}</button>}
            }).collect_view()}</div>
            <h2>"Ukuran"</h2>
            <div class="options sizes">{sizes.into_iter().map(|name|{
                let active=name.clone();let opt=name.clone();let check=name.clone();
                view!{<button disabled=move||details.with_value(|d|d.stock(&color.get(),&check).is_none())
                  aria-pressed=move||(size.get()==active).to_string()
                  on:click=move |_|{size.set(opt.clone());qty.set(1);message.set(String::new())}>{name}</button>}
            }).collect_view()}</div>
            <details><summary>"Panduan ukuran"</summary><p>{guide}</p></details>
            <div class="quantity">
              <button aria-label="Kurangi jumlah" disabled=move||{qty.get()<=1} on:click=move |_|qty.update(|q|*q-=1)>"−"</button>
              <output>{move||qty.get()}</output>
              <button aria-label="Tambah jumlah" disabled=move||{qty.get()>=left()} on:click=move |_|qty.update(|q|*q+=1)>"+"</button>
              <small>{move||if left()>0{format!("{} tersedia",left())}else if item.available{"Pilih ukuran".into()}else{"Stok habis".into()}}</small>
            </div>
            <p class="variant-alert" hidden=move||message.get().is_empty() role="alert">{move||message.get()}</p>
            <div class="buybar">
              <button class="heart" aria-label="Ubah favorit" disabled=move||busy.get() on:click=move |_|submit("wish")>"♡"</button>
              <button value="add" disabled=move||busy.get()||left()==0 on:click=move |_|submit("add")>"+ Keranjang"</button>
              <button value="buy" disabled=move||busy.get()||left()==0 on:click=move |_|submit("buy")>"Beli sekarang"</button>
            </div>
          </div>
        </div>
        <article><h2>"Deskripsi produk"</h2><p>{data.description}</p></article>
        <article><h2>"Ulasan pembeli"</h2>
          {data.reviews.is_empty().then_some("Belum ada ulasan.")}
          {data.reviews.into_iter().map(|(r,text)|view!{<p><b>{r}" ★ "</b>{text}</p>}).collect_view()}
        </article>
      </section>
    }
}
