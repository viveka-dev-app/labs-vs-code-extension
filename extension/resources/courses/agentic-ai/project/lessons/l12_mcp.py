import asyncio
from viveka_trace import recorder
from viveka.mcp_client import fetch_sales
from viveka.sales import get_sales

if __name__ == '__main__':
    with recorder.observed_call('lesson', 'mcp:sales', 'fetch_sales', 'mcp_client', source_kind='orchestrator'):
        result = asyncio.run(fetch_sales('Bengaluru'))
    with recorder.observed_call('lesson', 'tool:get_sales', 'get_sales', 'tool', source_kind='orchestrator'):
        expected = get_sales('Bengaluru')
    assert result == expected
    print(result)
