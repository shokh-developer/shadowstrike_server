import os
import requests
from telegram import Update
from telegram.ext import Application, CommandHandler, ContextTypes
from telegram.error import Conflict


def _load_dotenv_if_present():
    # Minimal .env loader to avoid extra dependencies.
    # Only sets vars that are not already present in the environment.
    here = os.path.dirname(os.path.abspath(__file__))
    env_path = os.path.join(here, ".env")
    if not os.path.exists(env_path):
        return
    try:
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip("\"").strip("'")
                if k and (k not in os.environ or not os.environ.get(k)):
                    os.environ[k] = v
    except Exception:
        # If .env can't be read, just continue with normal env vars.
        return


_load_dotenv_if_present()

BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
SERVER_BASE_URL = os.getenv("SERVER_BASE_URL", "http://127.0.0.1:3001").rstrip("/")
BOT_API_KEY = os.getenv("BOT_API_KEY", "").strip()
BOT_ADMIN_USERNAME = os.getenv("BOT_ADMIN_USERNAME", "").strip().lower()


def _headers():
    return {
        "Content-Type": "application/json",
        "x-bot-api-key": BOT_API_KEY,
    }


async def start_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text(
        "ShadowStrike bot.\n"
        "1) /connect <code> - appdagi bot code bilan account ulash\n"
        "2) /reset <new_password> - parolni almashtirish (eski parol so'ralmaydi)\n"
        "3) /ban <game_username> va /unban <game_username> (admin)"
    )


async def link_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if len(context.args) < 1:
        await update.message.reply_text("Foydalanish: /link <game_username>")
        return
    tg_username = (update.effective_user.username or "").lower().strip()
    if not tg_username:
        await update.message.reply_text("Telegram username yo'q. Telegram'da username o'rnating.")
        return

    username = context.args[0].strip().lower()
    try:
        res = requests.post(
            f"{SERVER_BASE_URL}/api/profile/link-telegram",
            json={"username": username, "telegramUsername": tg_username},
            timeout=10,
        )
        data = res.json()
    except Exception as e:
        await update.message.reply_text(f"Server xatosi: {e}")
        return

    if data.get("ok"):
        await update.message.reply_text(f"Ulandi: {username} <-> @{tg_username}")
    else:
        await update.message.reply_text(f"Xatolik: {data.get('message', 'unknown')}")


async def connect_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if len(context.args) < 1:
        await update.message.reply_text("Foydalanish: /connect <code>")
        return
    tg_username = (update.effective_user.username or "").lower().strip()
    if not tg_username:
        await update.message.reply_text("Telegram username yo'q. Telegram'da username o'rnating.")
        return
    if not BOT_API_KEY:
        await update.message.reply_text("BOT_API_KEY sozlanmagan.")
        return

    code = context.args[0].strip().upper()
    try:
        res = requests.post(
            f"{SERVER_BASE_URL}/api/profile/link-code/confirm",
            json={"code": code, "telegramUsername": tg_username},
            headers=_headers(),
            timeout=10,
        )
        data = res.json()
    except Exception as e:
        await update.message.reply_text(f"Server xatosi: {e}")
        return

    if data.get("ok"):
        await update.message.reply_text(
            f"Muvaffaqiyatli ulanildi.\n"
            f"Account: {data.get('username')}\n"
            f"Telegram: @{tg_username}"
        )
    else:
        await update.message.reply_text(f"Xatolik: {data.get('message', 'unknown')}")


async def reset_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if len(context.args) < 1:
        await update.message.reply_text("Foydalanish: /reset <new_password>")
        return
    tg_username = (update.effective_user.username or "").lower().strip()
    if not tg_username:
        await update.message.reply_text("Telegram username yo'q. Telegram'da username o'rnating.")
        return
    if not BOT_API_KEY:
        await update.message.reply_text("BOT_API_KEY sozlanmagan.")
        return

    new_password = context.args[0].strip()

    try:
        res = requests.post(
            f"{SERVER_BASE_URL}/api/profile/reset-self-from-telegram",
            json={
                "telegramUsername": tg_username,
                "newPassword": new_password,
            },
            headers=_headers(),
            timeout=10,
        )
        data = res.json()
    except Exception as e:
        await update.message.reply_text(f"Server xatosi: {e}")
        return

    if data.get("ok"):
        await update.message.reply_text(f"Parol yangilandi: {data.get('username')}")
    else:
        await update.message.reply_text(f"Xatolik: {data.get('message', 'unknown')}")


async def _set_block(update: Update, username: str, blocked: bool):
    tg_username = (update.effective_user.username or "").lower().strip()
    if not BOT_API_KEY:
        await update.message.reply_text("BOT_API_KEY sozlanmagan.")
        return
    if not BOT_ADMIN_USERNAME:
        await update.message.reply_text("BOT_ADMIN_USERNAME sozlanmagan.")
        return
    if tg_username != BOT_ADMIN_USERNAME:
        await update.message.reply_text("Sizda ruxsat yo'q.")
        return
    try:
        res = requests.post(
            f"{SERVER_BASE_URL}/api/profile/admin/block",
            json={
                "username": username,
                "blocked": blocked,
                "actorTelegramUsername": tg_username,
            },
            headers=_headers(),
            timeout=10,
        )
        data = res.json()
    except Exception as e:
        await update.message.reply_text(f"Server xatosi: {e}")
        return

    if data.get("ok"):
        await update.message.reply_text(f"{username}: {'blocked' if blocked else 'unblocked'}")
    else:
        await update.message.reply_text(f"Xatolik: {data.get('message', 'unknown')}")


async def ban_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if len(context.args) < 1:
        await update.message.reply_text("Foydalanish: /ban <game_username>")
        return
    await _set_block(update, context.args[0].strip().lower(), True)


async def unban_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if len(context.args) < 1:
        await update.message.reply_text("Foydalanish: /unban <game_username>")
        return
    await _set_block(update, context.args[0].strip().lower(), False)


def main():
    if not BOT_TOKEN:
        raise RuntimeError("TELEGRAM_BOT_TOKEN topilmadi")
    app = Application.builder().token(BOT_TOKEN).build()
    app.add_handler(CommandHandler("start", start_cmd))
    app.add_handler(CommandHandler("link", link_cmd))
    app.add_handler(CommandHandler("connect", connect_cmd))
    app.add_handler(CommandHandler("reset", reset_cmd))
    app.add_handler(CommandHandler("ban", ban_cmd))
    app.add_handler(CommandHandler("unban", unban_cmd))
    try:
        app.run_polling()
    except Conflict:
        # This happens when another instance is polling getUpdates with the same token.
        raise SystemExit(
            "Conflict: boshqa bot instance ishlayapti (shu token bilan getUpdates).\n"
            "Windows'da tekshirish:\n"
            "  Get-CimInstance Win32_Process -Filter \"Name like 'python%'\" | Select-Object ProcessId,CommandLine\n"
            "Keyin botni qayta ishga tushiring."
        )


if __name__ == "__main__":
    main()
