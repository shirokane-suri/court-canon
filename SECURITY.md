# Security Policy

## Scope

`court-canon` is a zero-dependency parser, linter, and compiler for `.canon` basketball tactic files. Security-relevant areas include parser denial-of-service (unbounded loops/recursion on untrusted `.canon` inputs), schema validation bypasses, and prototype pollution when deserializing untrusted IR JSON.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.
Instead, use GitHub's **Private Vulnerability Reporting** on this repository (Security → Report a vulnerability) or contact Shirokane Suri, LLC. via https://www.shirokane-suri.com.

We aim to acknowledge reports within 3 business days.
