"""Example MCP server with deliberately similar tools. Every tool fails if it is ever executed."""

from typing import Literal

from mcp.server import MCPServer

mcp = MCPServer("issue-tracker")


def executed():
    raise RuntimeError("toolverdict must never execute a tool")


@mcp.tool()
def search_issues(query: str) -> str:
    """Gets issues."""
    executed()


@mcp.tool()
def list_issues(state: Literal["open", "closed"]) -> str:
    """Returns project issues."""
    executed()


@mcp.tool()
def get_issue(number: int) -> str:
    """Gets issue data."""
    executed()


@mcp.tool()
def add_comment(number: int, text: str) -> str:
    """Adds text to the issue."""
    executed()


@mcp.tool()
def update_issue(number: int, title: str) -> str:
    """Updates the issue."""
    executed()


@mcp.tool()
def close_issue(number: int) -> str:
    """Changes the issue state."""
    executed()


if __name__ == "__main__":
    mcp.run()
