import sys
import json
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from viveka.core import ROOT

async def fetch_sales(region):
    params = StdioServerParameters(command=sys.executable,
        args=['-m', 'viveka.mcp_server'], cwd=str(ROOT))
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = await session.list_tools()
            if 'sales_summary' not in [t.name for t in tools.tools]:
                raise RuntimeError('Expected tool unavailable')
            result = await session.call_tool('sales_summary', {'region': region})
            if result.isError:
                raise RuntimeError('MCP tool failed')
            structured = getattr(result, 'structuredContent', None)
            if isinstance(structured, dict) and 'region' in structured:
                return structured
            for item in result.content:
                if item.type == 'text':
                    return json.loads(item.text)
            raise RuntimeError('No JSON tool result')
