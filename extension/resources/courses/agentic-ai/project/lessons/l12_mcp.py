import asyncio
from viveka.core import observed_call
from viveka.mcp_client import fetch_sales
from viveka.sales import get_sales

if __name__ == '__main__':
    with observed_call('lesson', 'mcp:sales', 'fetch_sales', 'mcp_client'):
        result = asyncio.run(fetch_sales('Bengaluru'))
    with observed_call('lesson', 'tool:get_sales', 'get_sales', 'tool'):
        expected = get_sales('Bengaluru')
    assert result == expected
    print(result)
