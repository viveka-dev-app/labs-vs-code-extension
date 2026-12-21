"""Synthetic local sales lookup for reading and editing; execution arrives in M2."""
import csv
from pathlib import Path
from viveka_trace import recorder


def sales_for(region: str) -> dict[str, int] | None:
    with recorder.observed_call('lesson', 'tool:csv_sales', 'sales_for', 'tool', source_kind='orchestrator'):
        with (Path(__file__).parents[1] / "data" / "sales.csv").open(newline="") as source:
            for row in csv.DictReader(source):
                if row["region"] == region:
                    revenue = int(row["revenue"])
                    return {"revenue": revenue, "variance": revenue - int(row["target"])}
        return None


if __name__ == "__main__":
    for region in ("North", "South"):
        print(region, sales_for(region))
