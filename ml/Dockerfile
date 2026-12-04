FROM python:3.12-alpine
WORKDIR /app
COPY --chown=10001:10001 app ./app
USER 10001
EXPOSE 8000
CMD ["python", "-m", "app.server"]
