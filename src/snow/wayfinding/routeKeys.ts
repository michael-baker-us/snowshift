export const routeKeys = {
  west: { name: 'West Ridge', dye: '#306794', map: '#58baff' },
  east: { name: 'East Ridge', dye: '#aa3944', map: '#ff7479' },
  high: { name: 'High Bank', dye: '#335d96', map: '#63a9ff' },
  gully: { name: 'Rime Gully', dye: '#277567', map: '#3be2ba' },
  chute: { name: 'Lower Chute', dye: '#348566', map: '#42deb0' },
  jump: { name: 'Jump Line', dye: '#e7a538', map: '#ffcf52' },
}
export type Lane = keyof typeof routeKeys
export const crownKeys = [routeKeys.jump, routeKeys.gully, routeKeys.high]
