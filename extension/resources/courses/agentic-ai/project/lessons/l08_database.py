"""Synthetic local sales lookup for reading and editing; execution arrives in M2."""
import csv
from pathlib import Path
from viveka.core import observed_call


def sales_for(region: str) -> dict[str, int] | None:
    with observed_call('lesson', 'tool:csv_sales', 'sales_for', 'tool'):
        with (Path(__file__).parents[1] / "data" / "sales.csv").open(newline="") as source:
            for row in csv.DictReader(source):
                if row["region"] == region:
                    revenue = int(row["revenue"])
                    return {"revenue": revenue, "variance": revenue - int(row["target"])}
        return None


if __name__ == "__main__":
    for region in ("North", "South"):
        print(region, sales_for(region))
