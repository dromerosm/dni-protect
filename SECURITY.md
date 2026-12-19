# Security policy

dni-protect makes one promise: **the photo of your ID card never leaves your browser.** Anything that could break that promise is a security issue, for example:

- a way for the page to send data anywhere (a request, a form, a navigation, a redirect);
- a way for the page to keep data (cookies, browser storage);
- a way to change the page that people download or load, on its way to them;
- a black box that leaves the covered data readable in the PDF or JPG.

## Reporting

Please report it privately through [GitHub's private vulnerability reporting](https://github.com/dromerosm/dni-protect/security/advisories/new) for this repository. Do not open a public issue.

Include what you found, how to reproduce it, and which browser you used. You will get an answer within a week.

## Supported versions

Only the version live at https://dni-protect.crafted4ai.com, which is built from `main`, is supported. An offline copy you downloaded earlier does not update itself: download it again to get fixes.

## How the promise is checked

- The page's Content Security Policy blocks every connection (`connect-src 'none'`, `form-action 'none'`) and only runs scripts pinned by hash.
- `test/audit.mjs` fails on network or storage code, external resources, a CSP that differs from the expected one, any third-party script or any server code.
- The browser tests (`test/e2e`) load the page in Chromium, Firefox and WebKit and fail on any request, any stored data, metadata in the output, or a covered area visible in a downloaded file. They also open the offline copy from disk.
- A daily workflow checks that production serves exactly the page built from `main`.
