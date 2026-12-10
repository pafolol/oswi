# 3. MCP tools are the only way agents change a product

Status: accepted

The app hosts a small MCP server over HTTP. Agents get no file or shell tools, so every change is a typed patch that is validated, applied transactionally and recorded as events. The UI renders those events, which means everything shown as agent activity really happened.

The cost: anything agents should be able to do needs a tool.
