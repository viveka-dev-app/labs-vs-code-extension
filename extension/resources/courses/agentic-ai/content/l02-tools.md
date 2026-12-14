# 02 Tools and observations

## Objectives

- Describe why an agent calls a tool.
- Check a tool result before using it in an answer.

## Concept

A tool can return data that the model did not know in advance. The result still needs validation: check which source produced it, whether the requested region exists, and whether the units match the question.

## Steps

1. Imagine a tool that returns revenue and target for a named region.
2. List the fields you would require in its response.
3. Describe what the agent should do if the region is unknown.

## Expected behaviour

The agent should report an unknown region instead of inventing a value. This M0 preview has no runner.

## Hint

A successful tool call can still return an error or incomplete data.
