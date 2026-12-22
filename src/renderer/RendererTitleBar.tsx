import { ComponentProps } from 'react';
import {
  getLocaleCategoryLabel,
  getLocalePhrase,
} from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';
import { Clapperboard, Cog, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDragon } from '@fortawesome/free-solid-svg-icons';
import { Pages } from 'main/types';
import { VideoCategory } from 'types/VideoCategory';
import { Tooltip } from './components/Tooltip/Tooltip';
import { cn } from './components/utils';
import icon from '../../assets/icon.png';

const ipc = window.electron.ipcRenderer;

const TitleBarButton = ({
  children,
  className,
  ...props
}: ComponentProps<'button'>) => {
  return (
    <button
      type="button"
      className={cn(
        'w-8 h-8 bg-transparent border-0 text-white text-base outline-none hover:bg-foreground',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
};

interface IProps {
  language: Language;
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  page: Pages;
  category: VideoCategory;
  onSelectCategory: (category: VideoCategory) => void;
  onSelectPage: (page: Pages) => void;
}

export default function RendererTitleBar({
  language,
  sidebarWidth,
  sidebarCollapsed,
  onToggleSidebar,
  page,
  category,
  onSelectCategory,
  onSelectPage,
}: IProps) {
  const clickedHide = () => {
    ipc.sendMessage('window', ['minimize']);
  };

  const clickedResize = () => {
    ipc.sendMessage('window', ['resize']);
  };

  const clickedQuit = () => {
    ipc.sendMessage('window', ['quit']);
  };

  const toggleLabel = getLocalePhrase(
    language,
    sidebarCollapsed
      ? Phrase.ExpandSidebarTooltip
      : Phrase.CollapseSidebarTooltip,
  );

  const quickNavItems = [
    {
      id: 'title-bar-nav-raids',
      label: getLocaleCategoryLabel(language, VideoCategory.Raids),
      active: page === Pages.None && category === VideoCategory.Raids,
      icon: <FontAwesomeIcon icon={faDragon} fixedWidth />,
      onClick: () => onSelectCategory(VideoCategory.Raids),
    },
    {
      id: 'title-bar-nav-clips',
      label: getLocaleCategoryLabel(language, VideoCategory.Clips),
      active: page === Pages.None && category === VideoCategory.Clips,
      icon: <Clapperboard size={16} />,
      onClick: () => onSelectCategory(VideoCategory.Clips),
    },
    {
      id: 'title-bar-nav-settings',
      label: getLocalePhrase(language, Phrase.SettingsHeading),
      active: page === Pages.Settings,
      icon: <Cog size={16} />,
      onClick: () => onSelectPage(Pages.Settings),
    },
  ];

  return (
    <div
      id="title-bar"
      className="w-full h-[32px] bg-background flex items-center justify-center px-2 pr-0 absolute top-0 left-0 z-20"
    >
      <Tooltip content={toggleLabel} side="bottom">
        <button
          id="title-bar-toggle"
          type="button"
          className="absolute top-0 flex h-8 w-8 items-center justify-center border-0 bg-transparent text-white/80 outline-none transition-colors hover:bg-foreground hover:text-white focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          style={{ left: sidebarCollapsed ? 0 : sidebarWidth }}
          aria-label={toggleLabel}
          aria-expanded={!sidebarCollapsed}
          aria-controls="side-menu"
          onClick={onToggleSidebar}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen size={16} />
          ) : (
            <PanelLeftClose size={16} />
          )}
        </button>
      </Tooltip>
      {sidebarCollapsed && (
        <div
          id="title-bar-quick-nav"
          className="absolute left-8 top-0 flex h-8 items-center"
        >
          {quickNavItems.map((item) => {
            return (
              <Tooltip key={item.id} content={item.label} side="bottom">
                <button
                  id={item.id}
                  type="button"
                  className={cn(
                    'flex h-8 w-8 items-center justify-center border-0 bg-transparent outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                    item.active
                      ? 'bg-foreground text-white'
                      : 'text-white/80 hover:bg-foreground hover:text-white',
                  )}
                  aria-label={item.label}
                  aria-current={item.active ? 'page' : undefined}
                  onClick={item.onClick}
                >
                  {item.icon}
                </button>
              </Tooltip>
            );
          })}
        </div>
      )}
      <img
        src={icon}
        style={{ width: '20px', height: '20px', marginRight: 8 }}
      />
      <div className="text-popover-foreground font-semibold text-sm font-sans">
        Warcraft Recorder
      </div>
      <div id="title-bar-btns" className="ml-auto absolute right-0 top-0">
        <TitleBarButton id="min-btn" onClick={clickedHide}>
          🗕
        </TitleBarButton>
        <TitleBarButton id="max-btn" onClick={clickedResize}>
          🗗
        </TitleBarButton>
        <TitleBarButton
          id="close-btn"
          className="hover:bg-destructive"
          onClick={clickedQuit}
        >
          ✖
        </TitleBarButton>
      </div>
    </div>
  );
}
