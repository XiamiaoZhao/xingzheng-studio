# 官网需求收集（仅 Python 标准库）

客户在官网点击发送后，`POST /api/requests` 将需求写入服务器上的 SQLite。公开接口仅接收需求及提供健康检查；读取、导出与删除仅通过 SSH 下的管理员脚本完成。Python 3.10 或更高版本，无第三方依赖。

## 运行与配置

将本目录中的 `server.py`、`admin.py` 部署在 `/opt/xingzheng-leads/`，不要放入公开静态目录 `/var/www`。创建无交互登录的专用系统用户 `xingzheng-leads`。复制 `config.env.example` 为 `/etc/xingzheng-leads.env`（权限 `0600`），再安装同目录的 systemd 样例。

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now xingzheng-leads
sudo systemctl status xingzheng-leads
```

| 变量 | 默认值 / 用途 |
| --- | --- |
| `LEADS_BIND` | `127.0.0.1`，示例部署绑定 Docker bridge 的 `172.17.0.1` |
| `LEADS_PORT` | `8765` |
| `LEADS_DB_PATH` | `/var/lib/xingzheng-leads/requests.sqlite3`，不得放入公开目录 |
| `PUBLIC_ORIGINS` | `http://60.205.4.136`，逗号分隔；所有提交必须带匹配的 `Origin` |
| `TRUSTED_PROXY_IPS` | `127.0.0.1,::1`；示例为实际 Nginx 容器 IP，仅信任这些直连代理的单一 `X-Real-IP` |
| `RATE_WINDOW_SECONDS` | `3600`，固定窗口秒数 |
| `RATE_IP_LIMIT` | `5`，每个来源 IP 每窗口最多成功创建 5 条需求 |
| `RATE_GLOBAL_LIMIT` | `100`，全站每窗口最多成功创建 100 条需求 |
| `LEADS_RATE_SECRET_FILE` | 默认数据库同目录的 `rate-secret`，初次自动生成，权限 `0600` |

当前服务器采用配置样例的限频：每 IP 每 10 分钟 8 条、全站每 10 分钟 60 条；表格中的数值为程序未配置时的默认值。

`StateDirectory` 将数据库目录设为 `0700`，数据库、密钥、备份和 CSV 均为 `0600`。生产服务仅输出启动和无客户细节的错误提示；不打印需求、联系方式或 IP。数据库不存原始 IP 或 User-Agent；限频键是使用服务私有随机密钥生成的 HMAC，过期键在下次创建需求时清理。保留密钥可使限频跨重启生效。

Nginx 的 `/api/` 应仅转发至私网监听地址，覆盖 `X-Real-IP` 为 `$remote_addr`，清空客户端提供的 `X-Forwarded-For`，限制请求体为 `16k`，并设置读取与连接超时。不要开放 8765 到公网。`TRUSTED_PROXY_IPS` 需要与实际 Nginx 容器直连地址一致；容器地址变动后同步更新。前端通过同源相对路径 `/api/requests` 发送，不开放跨域读取。浏览器 来源检查和隐藏字段用于减少误用，公开表单本身不要求客户账号。

现有主机的完整 Nginx 配置样例见 `nginx-default.conf`。它保留静态网页根目录，并为 `/api/` 加入私网代理。主机上保留一份 `/etc/xingzheng-website/default.conf`；当前配置复制进已有 `web` 容器后经 `nginx -t` 验证并热重载。容器日常重启会保留配置；如果日后删除并重建容器，应重新挂载或复制这份配置，并检查 Docker bridge 与容器 IP。

```sh
sudo docker cp /etc/xingzheng-website/default.conf web:/etc/nginx/conf.d/default.conf
sudo docker exec web nginx -t
sudo docker exec web nginx -s reload
```

## API 契约

发送 `Content-Type: application/json`，请求体最多 16 KiB。字段只允许：

- `request_id`：客户端生成规范 UUID；作为幂等编号。
- `service`、`product`、`name`、`contact`：必填；最大字符数分别为 80 / 1600 / 80 / 160。
- `timeline`、`budget`、`demo`：选填；最大字符数分别为 100 / 80 / 500。预算省略时默认为“先确认范围”；服务和预算只接受 `server.py` 中与官网一致的选项。
- `demo` 只能为完整 HTTP(S) 参考链接；不读取该链接，不接受链接中的账号密码。
- `website`：隐藏防垃圾字段，应留空。未知字段、重复 JSON 字段、无效字符均拒绝。

首次保存返回 `201`；同一 UUID 与相同规范化内容重试返回 `200`，不产生第二条记录，也不消耗新建次数。响应含 `ok`、`request_id`、UTC 的 `created_at` 和客户可读的 `receipt_code`。同一编号换内容返回 `409`，校验错误 `400`，来源不符 `403`，过大 `413`，非 JSON `415`，限频 `429`（附 `Retry-After`），暂时不能存储 `503`。失败不会返回客户内容。

`GET /api/health` 仅返回 `{"ok":true}`。任何读取需求的公开路径都不存在；`GET /api/requests` 返回 `404`。SQLite 每次写入在事务中先检查幂等，再检查并更新持久化限频和需求；WAL、10 秒 busy timeout、每请求独立连接，避免并发重复写入。

## 管理员查看、导出、备份

仅在 SSH 里执行。命令默认读取服务器私有数据库；`--db` 可指定本地测试数据库。示例中的编号须替换为实际回执或 UUID。

```sh
sudo -u xingzheng-leads python3 /opt/xingzheng-leads/admin.py list --limit 20
sudo -u xingzheng-leads python3 /opt/xingzheng-leads/admin.py get XZ-20261218-0123456789AB
sudo -u xingzheng-leads python3 /opt/xingzheng-leads/admin.py export --output /var/lib/xingzheng-leads/requests-export.csv
sudo -u xingzheng-leads python3 /opt/xingzheng-leads/admin.py export --request-id XZ-20261218-0123456789AB --output /var/lib/xingzheng-leads/one-request.csv
sudo -u xingzheng-leads python3 /opt/xingzheng-leads/admin.py backup --output /var/lib/xingzheng-leads/requests-backup.sqlite3
```

文件必须是尚不存在的新路径，避免意外覆盖；脚本禁止导出到 `/var/www`。CSV 使用带 BOM 的 UTF-8，危险的公式开头加单引号，减少表格打开时的公式执行风险。备份使用 SQLite 在线备份 API，能够包含 WAL 中已提交的记录；不要直接在服务运行时只复制 `.sqlite3` 文件。

明确的上线测试记录可以按编号单条永久删除，两次编号必须完全一致：

```sh
sudo -u xingzheng-leads python3 /opt/xingzheng-leads/admin.py delete --request-id XZ-20261218-0123456789AB --confirm XZ-20261218-0123456789AB
```

删除使用 `secure_delete` 并尝试清理 WAL；此前单独保存的备份与导出仍须由管理员按保留规则清理。脚本不提供模糊匹配或全库清空命令。

## 本地验证

```sh
python3 -m unittest discover -s backend/tests -v
```

测试只启动本机临时端口、使用临时数据库：验证真实入库、幂等/并发重试、冲突、字段和来源校验、请求大小、持久化限频、代理头伪造、公开接口不提供客户信息、CSV 公式处理、在线备份与单条测试清理。
