import { useLang } from '@rspress/core/runtime';
import { containerStyle } from '@rstackjs/doc-ui/section-style';
import { ToolStack } from '@rstackjs/doc-ui/tool-stack';
import { Commands } from '../components/Commands';
import { GetStarted } from '../components/GetStarted';
import { Hero } from '../components/Hero';
import { HomeFooter } from '../components/HomeFooter';

export function HomeLayout() {
  const lang = useLang();
  return (
    <>
      <Hero />
      <Commands />
      <GetStarted />
      <section className={containerStyle}>
        <ToolStack lang={lang} current="rstack-cli" />
      </section>
      <HomeFooter />
    </>
  );
}
