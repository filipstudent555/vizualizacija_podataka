"""
Optional helper script.

Use it only if you download separate World Bank CSV files and want to merge them into the
format expected by the D3 project.

Expected input files in this folder or project root:
- gdp_growth.csv       World Bank indicator NY.GDP.MKTP.KD.ZG
- inflation.csv        World Bank indicator FP.CPI.TOTL.ZG
- unemployment.csv     World Bank unemployment indicator

Run:
python scripts/normalize_worldbank_csv.py

Output:
data/economic_data.csv
"""
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"

FILES = {
    "gdp_growth": ROOT / "gdp_growth.csv",
    "inflation": ROOT / "inflation.csv",
    "unemployment": ROOT / "unemployment.csv",
}

YEARS = [str(y) for y in range(1990, 2025)]


def read_worldbank_wide(path: Path, value_name: str) -> pd.DataFrame:
    # World Bank CSV exports often have metadata rows before the real header.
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

    # Optional simple region placeholder. You can replace this with World Bank metadata later.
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
