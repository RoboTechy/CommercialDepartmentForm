# ---- مرحله‌ی ۱: build رابط کاربری React ----
# تصویر پایه قابل تغییر است (مثلاً وقتی Docker Hub از سرور در دسترس نیست: NODE_IMAGE=<آینه>/library/node:20-slim)
ARG NODE_IMAGE=node:20-slim
FROM ${NODE_IMAGE} AS client-build
WORKDIR /client
COPY client/package.json client/package-lock.json ./
RUN npm ci --legacy-peer-deps
COPY client/ ./
RUN npm run build

# ---- مرحله‌ی ۲: سرویس اصلی (Express + SQLite + LDAP) ----
FROM ${NODE_IMAGE}

# tzdata لازم است تا ساعت داخل کانتینر با منطقه‌ی زمانی ایران (برای زمان‌بندی
# بکاپ خودکار نیمه‌شب) درست تنظیم شود. DEBIAN_FRONTEND=noninteractive و TZ از
# قبل تنظیم می‌شوند تا نصب tzdata هرگز منتظر پاسخ تعاملی (که در بیلد داکر
# هیچ‌وقت نمی‌رسد و بیلد را برای مدت طولانی معطل نگه می‌دارد) نماند.
ENV DEBIAN_FRONTEND=noninteractive
ENV TZ=Asia/Tehran
RUN apt-get update && apt-get install -y --no-install-recommends tzdata && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .
COPY --from=client-build /client/dist ./client/dist

ENV PORT=3000
EXPOSE 3000

CMD ["node", "server.js"]
