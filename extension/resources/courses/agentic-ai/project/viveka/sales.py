"""Trusted calculations: models never execute arbitrary SQL."""
import csv
import sqlite3
from contextlib import closing
from pydantic import BaseModel, ConfigDict
from typing import Literal
from viveka.core import ROOT

REGIONS = ('Bengaluru', 'Mumbai', 'Chennai')

class SalesArgs(BaseModel):
    model_config = ConfigDict(extra='forbid')
    region: Literal['Bengaluru', 'Mumbai', 'Chennai']


def sales_db():
    conn = sqlite3.connect(':memory:')
    conn.execute('CREATE TABLE sales(region TEXT, month TEXT, '
                 'revenue INTEGER, target INTEGER)')
    with (ROOT / 'data/sales_author.csv').open(newline='', encoding='utf-8') as f:
        rows = [(r['region'], r['month'], int(r['revenue']), int(r['target']))
                for r in csv.DictReader(f)]
    conn.executemany('INSERT INTO sales VALUES (?,?,?,?)', rows)
    return conn


def get_sales(region):
    args = SalesArgs(region=region)
    with closing(sales_db()) as conn:
        rows = conn.execute('SELECT month,revenue,target FROM sales '
                            'WHERE region=? ORDER BY month',
                            (args.region,)).fetchall()
    revenue = sum(r[1] for r in rows)
    target = sum(r[2] for r in rows)
    return {'region': args.region, 'revenue': revenue, 'target': target,
            'variance': revenue-target,
            'attainment_pct': round(100*revenue/target, 2),
            'months_below_target': [r[0] for r in rows if r[1]<r[2]]}
