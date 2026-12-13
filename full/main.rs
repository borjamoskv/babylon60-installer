// ERIDU's installed HTTP profile. The launcher owns the private Ollama process.
use eridu_infer::server::{create_router, AppState};
use std::net::Ipv4Addr;
use std::sync::Arc;
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let port = std::env::var("ERIDU_HTTP_PORT")?.parse::<u16>()?;
    let state = Arc::new(AppState::new()?);
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port)).await?;
    println!("ERIDU HTTP: http://{}", listener.local_addr()?);
    axum::serve(listener, create_router(state)).await?;
    Ok(())
}
