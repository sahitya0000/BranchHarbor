# Security Policy

## Supported Versions

Security fixes are made against the latest released version of Branch Harbor.
Please upgrade to the newest release before reporting an issue.

## Reporting a Vulnerability

**Do not report security vulnerabilities through public GitHub issues, discussions,
or pull requests.**

Instead, use GitHub's private vulnerability reporting:

1. Go to the [Security tab](https://github.com/sahitya0000/BranchHarbor/security)
   of this repository.
2. Select **Report a vulnerability** and fill in the form.

Please include as much of the following as you can:

- The type of issue (for example command injection, credential exposure, or
  unintended data loss).
- The extension, VS Code, Git, and operating-system versions.
- Step-by-step instructions to reproduce, ideally using a disposable repository.
- The impact of the issue and how an attacker could exploit it.

Do not include real credentials, private source code, or repository URLs that
contain tokens. You should receive an acknowledgement within a few days. Please
allow a reasonable amount of time for a fix before any public disclosure.

## Security Model

Branch Harbor collects no telemetry and stores no credentials. Git commands are
executed with `execFile` (never through a shell), and credential-like URL components
are redacted from the output channel. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
for the full safety model.
