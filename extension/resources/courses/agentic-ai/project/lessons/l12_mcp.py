import asyncio
from viveka.mcp_client import fetch_sales
from viveka.sales import get_sales

if __name__ == '__main__':
    result = asyncio.run(fetch_sales('Bengaluru'))
    assert result == get_sales('Bengaluru')
    print(result)
