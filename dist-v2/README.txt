AgriNET web app - build for https://v2.agrinet.us

1. Copy everything in this folder (including the hidden .htaccess file) to the web root of v2.agrinet.us.
2. The app is a single-page app: every path (e.g. /menu, /chart?siteId=...) must return index.html.
   - Apache: the included .htaccess does this (needs mod_rewrite and AllowOverride All).
   - Nginx: inside the server block add
         location / { try_files $uri $uri/ /index.html; }
3. Please serve it over HTTPS (needed for location access and the QR scanner).
