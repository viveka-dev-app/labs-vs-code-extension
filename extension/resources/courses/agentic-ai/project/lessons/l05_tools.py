"""Synthetic tool lookup for reading and editing; execution arrives in M2."""
import csv
from pathlib import Path


def revenue_for(region: str) -> str:
    with (Path(__file__).parents[1] / "data" / "sales.csv").open(newline="") as source:
        for row in csv.DictReader(source):
            if row["region"] == region:
                return row["revenue"]
    return "Unknown region"
