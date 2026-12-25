fn main() {
    for f in std::env::args().skip(1) {
        let t = std::time::Instant::now();
        println!("{f} {:?} in {:?}", tempo::from_stream(std::fs::read(&f).unwrap()), t.elapsed());
    }
}
