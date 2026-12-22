# Ubuntu deployment

Install Python 3, python3-venv, unzip and pip using your Ubuntu package manager.

1. Unzip Villa_Dentelle_Oblique_Ubuntu_Deploy.zip and enter the extracted directory.
2. Run chmod +x deploy_ubuntu.sh.
3. Run ./deploy_ubuntu.sh and open http://SERVER_IP:8080/.

For persistent operation, install a systemd unit with the actual user and extracted directory:

```ini
[Unit]
Description=Villa Dentelle Oblique
After=network.target

[Service]
User=YOUR_USER
WorkingDirectory=/path/to/Villa_Dentelle_Oblique_Ubuntu_Deploy
ExecStart=/path/to/Villa_Dentelle_Oblique_Ubuntu_Deploy/deploy_ubuntu.sh
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Save as /etc/systemd/system/villa.service, then run sudo systemctl daemon-reload and sudo systemctl enable --now villa.

An optional Nginx reverse proxy for an existing HTTPS certificate:

```nginx
server {
    listen 443 ssl;
    server_name YOUR_DOMAIN;
    ssl_certificate /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
