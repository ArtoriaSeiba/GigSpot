import { prisma } from '../src/lib/prisma';
import fs from 'fs';
import path from 'path';

async function main() {
  console.log('Exporting catalog structure without account or financial data...');

  const data = {
    users: [],
    accounts: [],
    bands: await prisma.band.findMany({ select: { id: true, name: true } }),
    bandMembers: [],
    gigs: await prisma.gig.findMany({ select: { id: true, title: true, date: true, venue: true, bandId: true } }),
    setlists: await prisma.setlist.findMany(),
    songs: await prisma.song.findMany(),
    setlistSongs: await prisma.setlistSong.findMany(),
    gear: [],
    bandInvites: [],
    financeTransactions: [],
    tasks: [],
  };

  const output = path.resolve(__dirname, '../.local-exports');
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'catalog.json'), JSON.stringify(data, null, 2), { mode: 0o600 });

  console.log('Exported to .local-exports/catalog.json');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
