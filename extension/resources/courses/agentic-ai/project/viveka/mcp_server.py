from mcp.server.fastmcp import FastMCP
from viveka.sales import get_sales

mcp = FastMCP('viveka-sales')

@mcp.tool()
def sales_summary(region: str) -> dict:
    """Read aggregate sales data for a supported region."""
    return get_sales(region)

if __name__ == '__main__':
    mcp.run(transport='stdio')
