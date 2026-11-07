/**
 * Loads optional user-supplied desktop artwork without changing the mobile layout.
 * On a missing asset the original bundled banner remains visible.
 */
export function DesktopBannerArt({file}:{file:'account-pc.png'|'friends-pc.png'|'market.jpeg'}){
 return <img className="desktop-banner-art" src={'/desktop-art/'+file} alt="" aria-hidden="true" decoding="async"
  onLoad={event=>event.currentTarget.parentElement?.classList.add('has-desktop-art')}
  onError={event=>{event.currentTarget.parentElement?.classList.remove('has-desktop-art');}}/>;
}
