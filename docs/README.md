# VisionMate – AI-Powered Digital Independence Assistant

VisionMate is an Android-first accessibility assistant (with responsive Expo Web support) built with **React Native (Expo + TypeScript + Expo Router)** and a planned **FastAPI + MongoDB + Gemini + Tesseract OCR** backend.

> **Important Safety Notice**: VisionMate is designed to assist with digital information, reading, and visual descriptions. It **does not** provide reliable obstacle detection and **must not** replace a white cane or mobility training.

## Project Structure

- `mobile/` — Expo React Native TypeScript application (Expo Router)
- `backend/` — FastAPI + MongoDB backend (scheduled for Phase 6)
- `docs/` — Architecture and API documentation

## Development Phases

- **Phase 1 (Implemented)**: Expo TypeScript setup, Expo Router navigation, Splash Screen, Onboarding, Login, Registration, Main Dashboard (5 feature cards + Microphone button), reusable accessible UI primitives, responsive Web support, and persisted Accessibility Settings (Dark/Light/System theme, High Contrast, Font Scale 1.0x–1.6x, English/Kannada/Hindi language support, `expo-speech` voice feedback, haptics, and reduce motion).
- **Phase 2 (Implemented)**: Voice Assistant screen, on-demand microphone permission handling (`expo-audio` / `expo-speech-recognition` / browser `getUserMedia`), live speech-to-text capture (Android development builds & supported web browsers, with safe Expo Go fallback), multilingual command processing (English, Kannada, Hindi), accessibility action routing, and spoken `expo-speech` responses.
- **Phase 3 (Implemented)**: AI Vision screen with on-demand camera capture (`expo-camera`), device image upload (`expo-image-picker`), backend `/api/vision/analyze` integration (with Phase 3 Preview Mode before Phase 6 FastAPI), spoken descriptions, uncertainty communication, and mobility safety notice.
- **Phase 4 (Implemented)**: Document Reader & OCR screen with `expo-document-picker` (PDF, image, text), local plain-text extraction + summarization + Q&A, backend `/api/document/{upload,read,ask}` integration (with Phase 4 Preview Mode for PDF/OCR before Phase 6 FastAPI + Tesseract), spoken playback, and document clear controls.
- **Phase 5 (Implemented)**: Professional Work Assistant screen (task organizer, professional email drafting with `ConfirmDialog`, resume builder with `ConfirmDialog`), Conversation History screen (unified replay, filtering, deletion controls), User Profile screen, and contextual follow-up voice commands (*"Repeat that"*, *"Make it larger"*, *"Open it"*, *"Add task ..."*).
- **Phase 6 (Implemented)**: FastAPI + MongoDB + JWT authentication (`bcrypt`), Gemini API + Tesseract OCR + `pypdf` endpoints, backend pytest suite, and full mobile client API integration (`EXPO_PUBLIC_API_URL` with safe offline fallback).
- **Phase 7 (Verified)**: Automated backend `pytest` suite (`3 passed`), mobile Jest unit tests (`10 passed`), strict TypeScript check (`npx tsc --noEmit`), Expo Web export (`995` modules, 17 bundles), and Android production JS bundle (`1301` modules) verified. Physical Android hardware + TalkBack + live MongoDB/Gemini/Tesseract verification checklist documented below.

## Running VisionMate (Windows PowerShell)

### 1. Start the FastAPI Backend
```powershell
cd "d:\Blind Vission\VisionMate\backend"
copy .env.example .env
# Edit .env to set MONGODB_URI, JWT_SECRET_KEY, GEMINI_API_KEY, and TESSERACT_CMD
.\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Start the Mobile / Web Client
```powershell
cd "d:\Blind Vission\VisionMate\mobile"
copy .env.example .env
# Set EXPO_PUBLIC_API_URL=http://localhost:8000 (Web) or http://<LAN-IP>:8000 (Android)
npx expo start
```

### 3. Run Automated Tests
```powershell
# Backend tests
cd "d:\Blind Vission\VisionMate\backend"
.\.venv\Scripts\python.exe -m pytest -v

# Mobile unit tests + TypeScript check
cd "d:\Blind Vission\VisionMate\mobile"
npm test -- --watchAll=false
npx tsc --noEmit
```
- **Phase 4**: Document Reader & OCR (PDF/image upload, Tesseract OCR, summaries, Q&A).
- **Phase 5**: Professional Work Assistant & Conversation History.
- **Phase 6**: FastAPI + MongoDB + JWT authentication and end-to-end API integration.
- **Phase 7**: End-to-end Android device and TalkBack verification.

