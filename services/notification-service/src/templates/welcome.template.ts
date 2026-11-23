export interface WelcomeEmailParams {
  username: string;
  email: string;
  interests?: string[];
}

export function renderWelcomeEmailHtml(params: WelcomeEmailParams): string {
  const { username, interests = [] } = params;
  const currentYear = new Date().getFullYear();

  const interestTagsHtml =
    interests.length > 0
      ? interests
          .map(
            (tag) =>
              `<span style="display:inline-block;background-color:#e0f2fe;color:#0369a1;padding:4px 10px;border-radius:12px;margin:2px 4px;font-size:13px;font-weight:500;">#${tag}</span>`,
          )
          .join(' ')
      : '<span style="color:#64748b;font-style:italic;">All trending hobbies</span>';

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to Hoppy! 🐇</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
  <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
    <div style="background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); padding: 28px 24px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -0.5px;">Welcome to Hoppy! 🐇</h1>
      <p style="color: #bfdbfe; margin: 8px 0 0 0; font-size: 14px;">Your local hobby community awaits</p>
    </div>
    <div style="padding: 28px 24px;">
      <p style="font-size: 16px; line-height: 1.5; margin: 0 0 16px 0;">Hi <strong>${username}</strong>,</p>
      <p style="font-size: 15px; line-height: 1.6; color: #334155; margin: 0 0 20px 0;">
        Thank you for joining Hoppy! Discover local clubs, join exciting events, and connect with people who share your passions.
      </p>
      <div style="margin: 20px 0; padding: 18px; background-color: #f1f5f9; border-radius: 8px; border-left: 4px solid #2563eb;">
        <p style="margin: 0 0 10px 0; font-size: 14px; font-weight: 600; color: #334155;">Your Selected Interests:</p>
        <div>${interestTagsHtml}</div>
      </div>
      <p style="font-size: 14px; line-height: 1.5; color: #64748b; margin: 20px 0 0 0;">
        You will receive alerts whenever new events matching your interests are scheduled in your area.
      </p>
    </div>
    <div style="border-top: 1px solid #e2e8f0; padding: 16px 24px; text-align: center; font-size: 12px; color: #94a3b8; background-color: #f8fafc;">
      &copy; ${currentYear} Hoppy. All rights reserved. &bull; <a href="#" style="color:#2563eb;text-decoration:none;">Privacy Policy</a>
    </div>
  </div>
</body>
</html>
  `.trim();
}

export function renderWelcomeEmailText(params: WelcomeEmailParams): string {
  const { username, interests = [] } = params;
  const interestText = interests.length > 0 ? interests.join(', ') : 'trending hobbies';
  return (
    `Hi ${username},\n\n` +
    `Welcome to Hoppy! 🐇\n` +
    `Thank you for joining our community. Explore hobbies and events matching your interests: ${interestText}.\n\n` +
    `Best regards,\nThe Hoppy Team`
  );
}
