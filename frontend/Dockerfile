# 构建阶段
FROM node:20.18-alpine AS builder

WORKDIR /app

# 复制package文件
COPY package*.json ./
RUN npm ci --include=dev

# 复制源代码
COPY . .

# 构建应用
RUN npm run build

# 运行阶段（锁定主次版本）
FROM nginx:1.27-alpine

# 复制构建文件
COPY --from=builder /app/dist /usr/share/nginx/html

# 复制nginx配置
COPY nginx.conf /etc/nginx/nginx.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
