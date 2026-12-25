# Lucie-AI: Real-Time 2D Live AI Companion

Lucie is a 2D anime companion you talk to by voice or text. The language model writes what she says *and* directs how she acts: every gesture is attached to a word and plays when she speaks it.

## 🌟 Key Features

- **AI-directed acting**: the model writes stage directions such as `[wave]` or `[emotion:shy]` into its reply. No gesture plays at random. She reacts to what is said, to being touched, and to long silences.
- **Drawn live, no model files**: a Canvas 2D character with a turning head, jointed arms, posable fingers and simulated hair that she can hold and pull.
- **Speech-synced mouth**: mouth shapes come from the spelling and timing of each word, scaled by the loudness of her voice.
- **Hands-free voice**: tap the mic once and talk; you can interrupt her mid-sentence.
- **Memory**: she remembers earlier conversations.

## 🏗️ Architecture

```mermaid
graph TD
    A[Browser] -- text, voice, touch --> B[FastAPI WebSocket]
    B -- Whisper --> C[Groq]
    B -- chat --> C
    C -- line with stage directions --> D[Director]
    D -- words + cues --> A
    D -- text --> E[edge-tts]
    E -- voice + word timings --> A
    A --> F[Performer, rig, hair physics, painter]
```

## 🚀 Quick Start

### Prerequisites

- Python 3.11+
- [Groq API Key](https://console.groq.com/)
- Modern web browser with Microphone access

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/vincenzo-afk/Lucie-AI.git
   cd Lucie-AI
   ```

2. **Set up the environment:**
   ```bash
   python -m venv venv
   source venv/bin/activate  # On Windows: venv\Scripts\activate
   pip install -r backend/requirements.txt
   ```

3. **Configure Environment Variables:**
   Create a `.env` file in the root directory:
   ```env
   GROQ_API_KEY=your_groq_api_key_here
   PORT=8000
   ```

4. **Run the application:**
   ```bash
   python -m backend.main
   ```
   Open `http://localhost:8000` in your browser.

## 🛠️ Technical Stack

- **Frontend**: vanilla ES modules and Canvas 2D, no build step or libraries.
- **Backend**: FastAPI, Uvicorn, WebSockets.
- **AI/ML**: Groq (`openai/gpt-oss-120b`, `whisper-large-v3-turbo`).
- **TTS**: edge-tts (Primary), gTTS (Fallback).
- **Deployment**: Render (Free/Starter Tier).

## 📂 Project Structure

- `/backend`: API, AI client, director (`director.py`), voice and memory.
- `/frontend/js/avatar`: the character. `actions.js` holds her gestures and emotions, `rig.js` the skeleton, `hair.js` the hair, `draw-*.js` the artwork.
- `/tests`: backend and avatar tests.

To add a gesture, define it in `actions.js` and describe it under `ACTIONS` in `backend/config.py`.

## 🧪 Tests

```bash
pip install pytest
python -m pytest tests
node --test tests/avatar.test.mjs
```

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request. See [CONTRIBUTING.md](CONTRIBUTING.md) for details.

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---
*Created by [vincenzo-afk](https://github.com/vincenzo-afk)*
