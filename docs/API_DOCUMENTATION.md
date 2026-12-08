# VisionMate API Documentation

Backend built with **FastAPI**, **MongoDB (Motor)**, **bcrypt + JWT**, **Google Gemini API (`google-genai`)**, and **Tesseract OCR / `pypdf`**.

Interactive OpenAPI docs are available automatically when the server is running:
- Swagger UI: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`

## Health Check

- `GET /health` — Reports server status, whether `GEMINI_API_KEY` is configured, and whether the `tesseract` binary is available.

## Endpoints

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | Register a new user (`users` + default `preferences`), return JWT |
| POST | `/api/auth/login` | Public | Authenticate user with bcrypt and return JWT |
| GET | `/api/auth/me` | Bearer JWT | Return current authenticated user profile |
| POST | `/api/assistant/chat` | Optional JWT | Context-aware Gemini chat (`conversations` collection) |
| POST | `/api/assistant/command` | Optional JWT | Classify voice commands and save turn |
| GET | `/api/conversations` | Bearer JWT | List saved user conversations |
| DELETE | `/api/conversations/{conversation_id}` | Bearer JWT | Delete a single conversation |
| DELETE | `/api/conversations` | Bearer JWT | Clear all conversations for user |
| POST | `/api/vision/analyze` | Optional JWT | Analyze image file or base64 payload via Gemini Vision |
| POST | `/api/document/upload` | Optional JWT | Upload PDF, image, or text file (`documents` collection) |
| POST | `/api/document/read` | Optional JWT | Extract text (`pypdf` / Tesseract OCR / text) & summarize |
| POST | `/api/document/ask` | Optional JWT | Answer questions grounded in extracted document text |
| DELETE | `/api/document/{document_id}` | Optional JWT | Delete uploaded document |
| POST | `/api/work/resume` | Optional JWT | Format ATS-friendly resume from user-provided data |
| POST | `/api/work/email/draft` | Optional JWT | Draft email (`requires_confirmation: true`, never auto-sent) |
| GET | `/api/work/tasks` | Bearer JWT | List user tasks (`tasks` collection) |
| POST | `/api/work/tasks` | Bearer JWT | Create task |
| PATCH | `/api/work/tasks/{task_id}` | Bearer JWT | Update task completion, title, or priority |
| DELETE | `/api/work/tasks/{task_id}` | Bearer JWT | Delete task |
| GET | `/api/preferences` | Bearer JWT | Fetch persisted accessibility preferences (`preferences` collection) |
| PUT | `/api/preferences` | Bearer JWT | Update accessibility preferences |
