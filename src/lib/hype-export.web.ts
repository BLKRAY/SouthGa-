import type { Athlete, Game, School } from '../types';
import type { HypeDesignDraft } from './hype';

type Championship = {
  id: string;
  school_id: string;
  sport_id: string | null;
  season_label: string;
  title: string;
  description: string | null;
};

const WIDTH = 1080;
const HEIGHT = 1350;

function safeColor(value: string | null | undefined, fallback: string): string {
  return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function formatGameDate(game?: Game): string {
  if (!game) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(game.game_date));
  } catch {
    return '';
  }
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [''];
}

function fitHeadline(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number, family: string, style: string) {
  for (let size = 112; size >= 44; size -= 4) {
    ctx.font = `${style} 900 ${size}px ${family}`;
    const lines = wrapLines(ctx, text, maxWidth);
    if (lines.length <= maxLines && lines.every((line) => ctx.measureText(line).width <= maxWidth)) {
      return { size, lines };
    }
  }
  ctx.font = `${style} 900 44px ${family}`;
  return { size: 44, lines: wrapLines(ctx, text, maxWidth).slice(0, maxLines) };
}

function loadImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url || !/^https:\/\//i.test(url)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };
    timer = setTimeout(() => finish(null), 4000);
    image.crossOrigin = 'anonymous';
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = url;
  });
}

function drawCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2,
) {
  const lines = wrapLines(ctx, text, maxWidth).slice(0, maxLines);
  lines.forEach((line, index) => ctx.fillText(line, x, y + index * lineHeight));
}

function drawCircularImage(ctx: CanvasRenderingContext2D, image: HTMLImageElement, cx: number, cy: number, diameter: number) {
  const scale = Math.max(diameter / image.naturalWidth, diameter / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, diameter / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(image, cx - width / 2, cy - height / 2, width, height);
  ctx.restore();
}

function drawCrest(ctx: CanvasRenderingContext2D, school: School | undefined, image: HTMLImageElement | null, cx: number, cy: number, radius: number, color: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = `${color}2E`;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = color;
  ctx.stroke();
  if (image) {
    drawCircularImage(ctx, image, cx, cy, radius * 2 - 16);
  } else {
    const initials = (school?.short_name || school?.name || 'SG')
      .split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
    ctx.fillStyle = color;
    ctx.font = '900 54px Anton, "Arial Narrow", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, cx, cy + 4);
  }
  ctx.restore();
}

export async function renderHypeGraphicToDataUrl(
  draft: HypeDesignDraft,
  schools: School[],
  games: Game[],
  athletes: Athlete[],
  championships: Championship[],
): Promise<string> {
  if (typeof document === 'undefined') throw new Error('Graphic export needs a browser canvas.');
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser could not create a graphic canvas.');

  const { artwork, category } = draft;
  const primary = safeColor(artwork.primaryColor, '#C62835');
  const accent = safeColor(artwork.accentColor, '#F0B44D');
  const homeSchool = schools.find((school) => school.id === artwork.schoolId);
  const opponent = schools.find((school) => school.id === artwork.opponentSchoolId);
  const game = games.find((item) => item.id === artwork.gameId);
  const athlete = athletes.find((item) => item.id === artwork.athleteId);
  const championship = championships.find((item) => item.id === artwork.championshipId);
  const paper = artwork.background === 'paper';
  const ink = paper ? '#141A21' : '#F7F8FA';
  const muted = paper ? '#596473' : '#AEB7C1';
  const background = paper ? '#F0EAE0' : artwork.background === 'night' ? '#090D13' : '#111A25';
  const headlineFamily = artwork.typography === 'classic'
    ? 'Georgia, "Times New Roman", serif'
    : artwork.typography === 'italic'
      ? 'Manrope, Arial, sans-serif'
      : 'Anton, "Arial Narrow", Impact, sans-serif';
  const headlineStyle = artwork.typography === 'italic' ? 'italic' : 'normal';
  const homeName = homeSchool?.short_name || homeSchool?.name || (game?.home_team ? (game.home_team.name?.trim() || game.home_team.school?.short_name || game.home_team.school?.name || 'Home') : 'HOME TEAM');
  const awayName = opponent?.short_name || opponent?.name || (game?.away_team ? (game.away_team.name?.trim() || game.away_team.school?.short_name || game.away_team.school?.name || 'Away') : 'AWAY TEAM');
  const showScore = category === 'final_score';
  const showDate = category === 'game_day' || category === 'schedule' || category === 'matchup';
  const isAthlete = category === 'athlete';
  const mainHeadline = championship?.title && category === 'championship' ? championship.title.toUpperCase() : (artwork.headline || 'YOUR HEADLINE').toUpperCase();

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  if (artwork.background === 'stadium') {
    ctx.save();
    ctx.translate(WIDTH / 2, HEIGHT * 0.52);
    ctx.rotate((-12 * Math.PI) / 180);
    ctx.strokeStyle = 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 2;
    for (let y = -420; y <= 420; y += 170) {
      ctx.beginPath();
      ctx.moveTo(-900, y);
      ctx.lineTo(900, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, WIDTH, 22);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 22, WIDTH * 0.3, 9);

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = '900 27px Manrope, Arial, sans-serif';
  ctx.fillStyle = muted;
  const brandText = 'SOUTHGA';
  ctx.fillText(brandText, 84, 107);
  const brandWidth = ctx.measureText(brandText).width;
  ctx.fillStyle = primary;
  ctx.fillText('+', 84 + brandWidth + 2, 107);
  ctx.textAlign = 'right';
  ctx.font = '800 19px "JetBrains Mono", monospace';
  ctx.fillStyle = muted;
  ctx.fillText((artwork.kicker || 'SOUTHGA+ SPORTS').toUpperCase(), WIDTH - 84, 105);

  const headline = fitHeadline(ctx, mainHeadline, WIDTH - 160, 3, headlineFamily, headlineStyle);
  ctx.textAlign = 'center';
  ctx.fillStyle = ink;
  const headlineLineHeight = Math.round(headline.size * 1.02);
  const headlineTop = 190;
  headline.lines.forEach((line, index) => {
    ctx.fillText(line, WIDTH / 2, headlineTop + index * headlineLineHeight);
  });
  let cursorY = headlineTop + (headline.lines.length - 1) * headlineLineHeight + 70;

  if (isAthlete) {
    const photoFrameWidth = 300;
    const photoFrameHeight = 360;
    const frameX = (WIDTH - photoFrameWidth) / 2;
    const frameY = cursorY + 18;
    const photo = athlete?.photo_approved ? await loadImage(athlete.photo_url) : null;
    roundedRect(ctx, frameX, frameY, photoFrameWidth, photoFrameHeight, 44);
    ctx.fillStyle = `${primary}2E`;
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = primary;
    ctx.stroke();
    if (photo) {
      ctx.save();
      roundedRect(ctx, frameX + 12, frameY + 12, photoFrameWidth - 24, photoFrameHeight - 24, 34);
      ctx.clip();
      const scale = Math.max((photoFrameWidth - 24) / photo.naturalWidth, (photoFrameHeight - 24) / photo.naturalHeight);
      const drawWidth = photo.naturalWidth * scale;
      const drawHeight = photo.naturalHeight * scale;
      ctx.drawImage(photo, WIDTH / 2 - drawWidth / 2, frameY + photoFrameHeight / 2 - drawHeight / 2, drawWidth, drawHeight);
      ctx.restore();
    } else {
      ctx.fillStyle = accent;
      ctx.font = '900 112px Anton, "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(athlete?.jersey_number || '00', WIDTH / 2, frameY + photoFrameHeight / 2);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = ink;
    ctx.font = '900 46px Manrope, Arial, sans-serif';
    ctx.fillText((athlete?.name || homeSchool?.name || 'ATHLETE NAME').toUpperCase(), WIDTH / 2, frameY + photoFrameHeight + 70);
    const detail = [athlete?.position, athlete?.class_year, homeSchool?.short_name || homeSchool?.name].filter(Boolean).join('  ·  ') || 'POSITION · CLASS · SCHOOL';
    ctx.fillStyle = muted;
    ctx.font = '800 23px Manrope, Arial, sans-serif';
    ctx.fillText(detail.toUpperCase(), WIDTH / 2, frameY + photoFrameHeight + 116);
    cursorY = frameY + photoFrameHeight + 165;
  } else {
    const [homeLogo, awayLogo] = await Promise.all([
      loadImage(homeSchool?.logo_url),
      loadImage(opponent?.logo_url),
    ]);
    const crestRadius = 86;
    const crestY = cursorY + crestRadius + 6;
    const awayColor = safeColor(opponent?.primary_color, accent);
    drawCrest(ctx, opponent, awayLogo, 236, crestY, crestRadius, awayColor);
    drawCrest(ctx, homeSchool, homeLogo, WIDTH - 236, crestY, crestRadius, primary);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ink;
    ctx.font = '900 31px Manrope, Arial, sans-serif';
    drawCenteredText(ctx, awayName.toUpperCase(), 236, crestY + crestRadius + 62, 310, 36, 2);
    drawCenteredText(ctx, homeName.toUpperCase(), WIDTH - 236, crestY + crestRadius + 62, 310, 36, 2);
    ctx.fillStyle = muted;
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.fillText('AWAY', 236, crestY + crestRadius + 148);
    ctx.fillText('HOME', WIDTH - 236, crestY + crestRadius + 148);

    ctx.fillStyle = accent;
    ctx.font = '900 52px Anton, "Arial Narrow", sans-serif';
    ctx.fillText(category === 'championship' ? '★' : 'VS', WIDTH / 2, crestY + 12);
    if (showScore) {
      const awayScore = game?.away_score === null || game?.away_score === undefined ? '—' : String(game.away_score);
      const homeScore = game?.home_score === null || game?.home_score === undefined ? '—' : String(game.home_score);
      ctx.fillStyle = ink;
      ctx.font = '900 64px Anton, "Arial Narrow", sans-serif';
      ctx.fillText(`${awayScore} – ${homeScore}`, WIDTH / 2, crestY + 86);
    }
    cursorY = crestY + crestRadius + 210;
  }

  ctx.textAlign = 'center';
  if (category === 'championship') {
    ctx.fillStyle = accent;
    ctx.font = '900 28px Manrope, Arial, sans-serif';
    ctx.fillText((championship?.season_label || artwork.subheadline || 'STATE CHAMPIONS').toUpperCase(), WIDTH / 2, cursorY);
    cursorY += 48;
  } else if (artwork.subheadline) {
    ctx.fillStyle = accent;
    ctx.font = '900 25px Manrope, Arial, sans-serif';
    ctx.fillText(artwork.subheadline.toUpperCase(), WIDTH / 2, cursorY);
    cursorY += 46;
  }
  if (showDate) {
    ctx.fillStyle = muted;
    ctx.font = '700 22px Manrope, Arial, sans-serif';
    ctx.fillText(formatGameDate(game) || 'DATE · TIME', WIDTH / 2, Math.min(cursorY, 1130));
  }

  ctx.strokeStyle = paper ? '#CAC2B7' : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(84, 1232);
  ctx.lineTo(WIDTH - 84, 1232);
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = muted;
  ctx.font = '800 18px Manrope, Arial, sans-serif';
  ctx.fillText((game?.sport?.name || 'SOUTHEAST GEORGIA ATHLETICS').toUpperCase(), 84, 1284);
  ctx.textAlign = 'right';
  ctx.fillStyle = primary;
  ctx.font = '900 18px "JetBrains Mono", monospace';
  ctx.fillText('SOUTHGA+ SPORTS', WIDTH - 84, 1284);

  return canvas.toDataURL('image/png');
}
