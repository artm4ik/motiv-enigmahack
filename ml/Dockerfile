FROM python:3.12-alpine
WORKDIR /app
COPY --chown=10001:10001 app ./app
COPY certs/russian-trusted-root.pem /app/certs/russian-trusted-root.pem
ENV GIGACHAT_CA_FILE=/app/certs/russian-trusted-root.pem
USER 10001
EXPOSE 8000
CMD ["python", "-m", "app.server"]
