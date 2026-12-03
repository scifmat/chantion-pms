# ChanTion PMS 招投标项目全流程管理系统

![Vue 3](https://img.shields.io/badge/Vue-3-4FC08D?logo=vuedotjs&logoColor=white) ![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodejs&logoColor=white) ![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white) ![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

一款面向企业招投标与项目协作的轻量级工作台，将招采项目从意向公示到完成招标的全流程、竞争对手情报与采购单位偏好分析收束在同一套系统中。内置访客（只读）、用户（可编辑与跟进）、管理员（系统管理与彻底删除）三级权限模型。

## 核心特性

- **敏捷项目管理** — 录入、查询、编辑、详情、高级查询、Excel 导出。
- **独立档案沉淀** — 采购单位、代理机构、竞争对手、评委四类档案及专属看板。
- **数据洞察看板** — 宏观大盘、月度趋势、竞争格局、客户渠道、全国热力地图。
- **项目跟进复盘** — 认领/释放、内部动态、四阶段复盘、个人待办看板。
- **严密安全管控** — 操作记录留痕、回收站机制、三级权限控制（访客/用户/管理员）。

## 技术栈

- **前端**：Vue 3 · Vite · Element Plus · ECharts
- **后端**：Express · Better-SQLite3
- **数据库**：SQLite（零配置、单文件、易备份）

## 快速启动（本地开发）

环境要求：Node.js 20+。依赖安装默认走国内镜像（见各目录 `.npmrc`）。

```bash
# 1. 生成环境配置（两个服务各一份）
cp server/.env.example server/.env
cp client/.env.example client/.env

# 2. 安装依赖
cd server && npm install
cd ../client && npm install

# 3. 启动服务：在两个终端分别执行
cd server && npm start        # 后端 http://localhost:3000
cd client && npm run dev      # 前端 http://localhost:5173
```

浏览器访问 `http://localhost:5173`。首次启动会自动创建数据库与默认管理员。

## 生产部署指南（Ubuntu）

生产模式下，前端打包为静态文件后由 Express 进程统一托管，页面与接口同源，无需单独启动前端服务。

### 1. 安装依赖并构建前端

```bash
cd server && npm install --omit=dev
cd ../client && npm install && npm run build   # 产物在 client/dist，后端会自动托管
```

### 2. 配置环境变量

```bash
cp server/.env.example server/.env
# 编辑 server/.env：务必修改 JWT_SECRET 与 ADMIN_PASSWORD
```

### 3. 使用 PM2 守护后端

```bash
sudo npm install -g pm2
cd server
pm2 start app.js --name chantion-pms
pm2 save
```

如需开机自启，执行 `pm2 startup`，它会输出一条 `sudo env PATH=... pm2 startup systemd ...` 命令——**复制该命令再手动执行一次**才会真正生效，随后再运行 `pm2 save`。

### 4. 配置 Nginx 反向代理

```nginx
server {
    listen 80;
    server_name your.domain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/chantion-pms /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### 5. 配置 Cron 每日数据库备份

```bash
# 编辑当前用户的 crontab
crontab -e

# 每天 02:30 备份数据库到 backup 目录，保留最近 30 天
30 2 * * * cp /opt/chantion-pms/server/data/chantion.db /opt/chantion-pms/server/backup/chantion-$(date +\%F).db && find /opt/chantion-pms/server/backup -name 'chantion-*.db' -mtime +30 -delete
```

> 数据库文件 `server/data/chantion.db` 不纳入版本库，请依赖上述备份策略保障数据安全。

## License

[MIT](./LICENSE) © 2026 ChanTion
