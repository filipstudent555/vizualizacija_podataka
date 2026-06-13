from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"

FILES = {
    "gdp_growth": ROOT / "data/gdp_growth.csv",
    "inflation": ROOT / "data/inflation.csv",
    "unemployment": ROOT / "data/unemployment.csv",
}

YEARS = [str(y) for y in range(1990, 2025)]


def read_worldbank_wide(path: Path, value_name: str) -> pd.DataFrame:
    raw = pd.read_csv(path, skiprows=4)
    raw = raw.rename(columns={
        "Country Name": "country_name",
        "Country Code": "country_code",
    })

    year_cols = [c for c in raw.columns if c[:4].isdigit() and c[:4] in YEARS]
    keep = ["country_name", "country_code"] + year_cols
    long = raw[keep].melt(
        id_vars=["country_name", "country_code"],
        value_vars=year_cols,
        var_name="year",
        value_name=value_name,
    )
    long["year"] = long["year"].astype(str).str[:4].astype(int)
    long[value_name] = pd.to_numeric(long[value_name], errors="coerce")
    return long


def main() -> None:
    merged = None
    for col, path in FILES.items():
        if not path.exists():
            raise FileNotFoundError(f"Missing input file: {path}")
        df = read_worldbank_wide(path, col)
        merged = df if merged is None else merged.merge(df, on=["country_name", "country_code", "year"], how="outer")

    merged["region"] = "Unknown"
    merged = merged[["country_code", "country_name", "region", "year", "gdp_growth", "inflation", "unemployment"]]
    merged = merged.sort_values(["country_name", "year"])

    DATA_DIR.mkdir(exist_ok=True)
    out = DATA_DIR / "economic_data.csv"
    merged.to_csv(out, index=False)
    print(f"Saved: {out}")
    print("Rows:", len(merged))


if __name__ == "__main__":
    main()
