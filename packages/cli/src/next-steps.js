export function printNextSteps(presetId, { deployedUrl, secretValues }) {
  if (!deployedUrl) return;

  console.log(`\nDeployed: ${deployedUrl}\n`);

  if (presetId === "bot-telegram") {
    console.log("Register the webhook with Telegram:");
    console.log(
      `curl "https://api.telegram.org/bot${secretValues.TELEGRAM_BOT_TOKEN}/setWebhook?url=${deployedUrl}/webhook&secret_token=${secretValues.TELEGRAM_WEBHOOK_SECRET}"`
    );
  } else if (presetId === "cms-github") {
    console.log(`Update your GitHub OAuth App's callback URL to: ${deployedUrl}/auth/github/callback`);
  } else if (presetId === "proxy-api") {
    console.log(`Try it: curl -H "X-API-Key: <your API_KEY>" "${deployedUrl}/?q=test"`);
  }
}
