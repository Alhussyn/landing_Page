const fs = require('fs');
const net = require('net');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_SINK_DIR = path.resolve(__dirname, '../../data/dev-mail-sink');

/**
 * Minimal dependency-free SMTP client using Node's net module.
 * Compatible with Mailpit, MailHog, local test SMTP sinks, and plain SMTP relays.
 */
function sendViaSmtp({ host, port, from, to, subject, text, html, timeoutMs = 5000 }) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port: Number(port) });
    socket.setTimeout(timeoutMs);

    let buffer = '';
    let step = 0;
    let settled = false;

    const boundary = `dvtch-${crypto.randomBytes(8).toString('hex')}`;
    const mimeBody = [
      `From: ${from}`,
      `To: <${to}>`,
      `Subject: ${subject}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=utf-8',
      '',
      text,
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=utf-8',
      '',
      html,
      '',
      `--${boundary}--`,
      '.'
    ].join('\r\n');

    const commands = [
      `EHLO localhost\r\n`,
      `MAIL FROM:<${from}>\r\n`,
      `RCPT TO:<${to}>\r\n`,
      `DATA\r\n`,
      `${mimeBody}\r\n`,
      `QUIT\r\n`
    ];

    function done(err, info) {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(info);
    }

    socket.on('timeout', () => done(new Error('SMTP connection timed out.')));
    socket.on('error', err => done(err));

    socket.on('data', chunk => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\r\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line) continue;
        // Wait for final line of multi-line SMTP response (e.g. 250-... vs 250 ...)
        if (/^\d{3}-/.test(line)) continue;
        const code = Number.parseInt(line.slice(0, 3), 10);
        if (!Number.isFinite(code) || code >= 400) {
          return done(new Error(`SMTP error (${line})`));
        }

        if (step < commands.length) {
          socket.write(commands[step]);
          step += 1;
        } else {
          return done(null, { delivered: true, transport: 'smtp', recipient: to });
        }
      }
    });
  });
}

/**
 * Writes an isolated development email envelope to disk when SMTP is not configured locally.
 */
function writeToDevSink({ sinkDir, from, to, subject, text, html }) {
  fs.mkdirSync(sinkDir, { recursive: true });
  const id = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const filePath = path.join(sinkDir, `${id}.json`);
  fs.writeFileSync(
    filePath,
    JSON.stringify(
      {
        id,
        from,
        to,
        subject,
        text,
        html,
        receivedAt: new Date().toISOString()
      },
      null,
      2
    ),
    'utf8'
  );
  return { delivered: true, transport: 'dev-sink', filePath, recipient: to };
}

/**
 * Creates a mail service configured from explicit options or environment variables.
 */
function createMailService(options = {}) {
  const smtpHost = options.smtpHost || process.env.SMTP_HOST || '';
  const smtpPort = Number(options.smtpPort || process.env.SMTP_PORT || 1025);
  const fromAddress = options.from || process.env.MAIL_FROM || 'no-reply@dvtch.local';
  const sinkDir = options.sinkDir || process.env.MAIL_SINK_DIR || DEFAULT_SINK_DIR;
  const isProduction = options.isProduction ?? process.env.NODE_ENV === 'production';

  async function sendMail({ to, subject, text, html }) {
    if (smtpHost) {
      return sendViaSmtp({
        host: smtpHost,
        port: smtpPort,
        from: fromAddress,
        to,
        subject,
        text,
        html
      });
    }

    if (isProduction) {
      throw new Error('Email transport is not configured in production.');
    }

    return writeToDevSink({ sinkDir, from: fromAddress, to, subject, text, html });
  }

  async function sendPasswordResetEmail({ to, firstName, resetUrl, expiresMinutes }) {
    const safeName = String(firstName || 'Customer').replace(/[<>]/g, '');
    const subject = 'DVTCH — Reset your account password';
    const text = [
      `Hello ${safeName},`,
      '',
      'We received a request to reset your DVTCH account password.',
      `Open this link within ${expiresMinutes} minutes to set a new password:`,
      resetUrl,
      '',
      'This link can only be used once. If you did not request this, you can safely ignore this email.'
    ].join('\n');

    const html = `
      <div style="font-family:Arial,sans-serif;color:#17201D;background:#E8E2D6;padding:24px">
        <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #D8D2C8;border-radius:16px;padding:28px">
          <p style="font-size:12px;letter-spacing:0.22em;text-transform:uppercase;color:#45484A;margin:0 0 12px">DVTCH Clothing Company</p>
          <h1 style="font-size:22px;margin:0 0 12px">Reset your password</h1>
          <p style="line-height:1.6;color:#45484A">Hello ${safeName}, we received a request to reset the password for your DVTCH account.</p>
          <p style="margin:22px 0">
            <a href="${resetUrl}" style="display:inline-block;padding:12px 22px;background:#EF4F2B;color:#FFFFFF;text-decoration:none;border-radius:12px;font-weight:700">Reset Password</a>
          </p>
          <p style="font-size:13px;color:#45484A">This single-use link expires in ${expiresMinutes} minutes. If you did not request a reset, you can ignore this email.</p>
        </div>
      </div>
    `.trim();

    return sendMail({ to, subject, text, html });
  }

  return {
    sendMail,
    sendPasswordResetEmail
  };
}

/**
 * Starts an isolated local SMTP mail-sink server for integration and browser E2E testing.
 */
function startDevSmtpSink() {
  const messages = [];

  const server = net.createServer(socket => {
    let raw = '';
    let state = 'GREET';
    let current = { from: '', to: [], data: '' };
    let dataBuffer = '';

    socket.write('220 dvtch-test-smtp ESMTP\r\n');

    socket.on('data', chunk => {
      raw += chunk.toString('utf8');

      if (state === 'DATA') {
        dataBuffer += raw;
        raw = '';
        const endIdx = dataBuffer.indexOf('\r\n.\r\n');
        if (endIdx !== -1) {
          current.data = dataBuffer.slice(0, endIdx);
          const urlMatch = current.data.match(/https?:\/\/[^\s"<>]+\/reset-password\/\?token=[A-Za-z0-9_-]+/);
          messages.push({
            ...current,
            resetUrl: urlMatch ? urlMatch[0] : null,
            receivedAt: new Date().toISOString()
          });
          dataBuffer = dataBuffer.slice(endIdx + 5);
          state = 'CMD';
          socket.write('250 2.0.0 OK queued\r\n');
        }
        return;
      }

      const lines = raw.split('\r\n');
      raw = lines.pop() || '';
      for (const line of lines) {
        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-dvtch-test-smtp\r\n250 OK\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          current = { from: line.slice(10).trim(), to: [], data: '' };
          socket.write('250 2.1.0 OK\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          current.to.push(line.slice(8).trim());
          socket.write('250 2.1.5 OK\r\n');
        } else if (upper === 'DATA') {
          state = 'DATA';
          dataBuffer = raw;
          raw = '';
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
          break;
        } else if (upper === 'QUIT') {
          socket.write('221 2.0.0 Bye\r\n');
          socket.end();
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
  });

  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        host: '127.0.0.1',
        port,
        messages,
        clear: () => {
          messages.length = 0;
        },
        close: () => new Promise(done => server.close(done))
      });
    });
  });
}

module.exports = {
  createMailService,
  startDevSmtpSink
};
