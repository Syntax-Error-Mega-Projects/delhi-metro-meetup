import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.syntaxerrormegaprojects.delhimetromeetup',
  appName: 'Delhi Metro Meetup',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
