import React from 'react';
import { X, Home, Building2, Lock, Unlock } from 'lucide-react';
import {
  BOARD_SPACES,
  COLOR_GROUP_HEX,
  COLOR_GROUP_LABELS,
  isOwnableSpace,
} from '@shared/board';
import { GameState } from '@shared/types';
import { emitAction } from '../socket';

interface TitleDeedModalProps {
  spaceIndex: number;
  gameState: GameState;
  myPlayerId: string | null;
  onClose: () => void;
  onError: (msg: string) => void;
}

export const TitleDeedModal: React.FC<TitleDeedModalProps> = ({
  spaceIndex,
  gameState,
  myPlayerId,
  onClose,
  onError,
}) => {
  const space = BOARD_SPACES[spaceIndex];
  const prop = gameState.properties[spaceIndex];
  const owner = prop?.ownerId
    ? gameState.players.find((p) => p.id === prop.ownerId)
    : null;
  const isOwner = Boolean(myPlayerId && prop?.ownerId === myPlayerId);
  const canManageBuildings =
    isOwner &&
    gameState.phase !== 'lobby' &&
    gameState.phase !== 'auction' &&
    gameState.phase !== 'game_over';

  const mortgageVal = space.mortgage ?? Math.floor((space.price ?? 0) / 2);
  const unmortgageCost = mortgageVal + Math.ceil(mortgageVal / 10);

  const act = (event: string, payload: Record<string, unknown>) => {
    emitAction(event, { roomId: gameState.roomId, ...payload }).catch((e) =>
      onError(e.message)
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Detail Petak #{space.index}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {isOwnableSpace(space) ? (
          <div className="deed-card">
            <div
              className="deed-header"
              style={{
                background: space.colorGroup
                  ? COLOR_GROUP_HEX[space.colorGroup]
                  : space.type === 'railroad'
                    ? '#1e293b'
                    : '#eab308',
                color:
                  space.colorGroup === 'yellow' || space.colorGroup === 'light_blue' || space.type === 'utility'
                    ? '#0f172a'
                    : '#fff',
              }}
            >
              <div style={{ fontSize: '0.7rem', letterSpacing: 1.5, textTransform: 'uppercase' }}>
                {space.colorGroup
                  ? `Sertifikat Grup ${COLOR_GROUP_LABELS[space.colorGroup]}`
                  : space.type === 'railroad'
                    ? 'Stasiun Kereta (Railroad)'
                    : 'Perusahaan Utilitas'}
              </div>
              <div style={{ fontSize: '1.15rem', marginTop: 2 }}>{space.name}</div>
            </div>

            <table className="deed-table">
              <tbody>
                <tr>
                  <td>Harga Beli</td>
                  <td>${space.price}</td>
                </tr>
                {space.rents && (
                  <>
                    <tr>
                      <td>Sewa (Tanah Kosong)</td>
                      <td>${space.rents[0]} (Monopoli: ${space.rents[0] * 2})</td>
                    </tr>
                    <tr>
                      <td>Dengan 1 Rumah</td>
                      <td>${space.rents[1]}</td>
                    </tr>
                    <tr>
                      <td>Dengan 2 Rumah</td>
                      <td>${space.rents[2]}</td>
                    </tr>
                    <tr>
                      <td>Dengan 3 Rumah</td>
                      <td>${space.rents[3]}</td>
                    </tr>
                    <tr>
                      <td>Dengan 4 Rumah</td>
                      <td>${space.rents[4]}</td>
                    </tr>
                    <tr>
                      <td>Dengan HOTEL</td>
                      <td>${space.rents[5]}</td>
                    </tr>
                    <tr>
                      <td>Harga Rumah / Hotel</td>
                      <td>${space.houseCost} per unit</td>
                    </tr>
                  </>
                )}
                {space.railroadRents && (
                  <>
                    <tr><td>Punya 1 Stasiun</td><td>${space.railroadRents[0]}</td></tr>
                    <tr><td>Punya 2 Stasiun</td><td>${space.railroadRents[1]}</td></tr>
                    <tr><td>Punya 3 Stasiun</td><td>${space.railroadRents[2]}</td></tr>
                    <tr><td>Punya 4 Stasiun</td><td>${space.railroadRents[3]}</td></tr>
                  </>
                )}
                {space.type === 'utility' && (
                  <>
                    <tr><td>Jika punya 1 Utilitas</td><td>4 × Angka Dadu</td></tr>
                    <tr><td>Jika punya 2 Utilitas</td><td>10 × Angka Dadu</td></tr>
                  </>
                )}
                <tr>
                  <td>Nilai Gadai</td>
                  <td>${mortgageVal} (Tebus: ${unmortgageCost})</td>
                </tr>
                <tr>
                  <td>Pemilik Saat Ini</td>
                  <td>{owner ? owner.name : 'Bank (Belum Dimiliki)'}</td>
                </tr>
                {prop && (
                  <tr>
                    <td>Status</td>
                    <td>
                      {prop.mortgaged
                        ? 'DIGADAI'
                        : prop.houses === 5
                          ? '1 Hotel'
                          : prop.houses > 0
                            ? `${prop.houses} Rumah`
                            : 'Belum Dibangun'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {canManageBuildings && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                {space.type === 'property' && !prop.mortgaged && prop.houses < 5 && (
                  <button
                    className="btn btn-success btn-sm"
                    onClick={() => act('game:build', { spaceIndex })}
                  >
                    <Home size={14} /> Bangun (-${space.houseCost})
                  </button>
                )}
                {space.type === 'property' && prop.houses > 0 && (
                  <button
                    className="btn btn-warning btn-sm"
                    onClick={() => act('game:sell_house', { spaceIndex })}
                  >
                    <Building2 size={14} /> Jual Bangunan (+${Math.floor((space.houseCost ?? 0) / 2)})
                  </button>
                )}
                {space.colorGroup && prop.houses > 0 && (
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => act('game:sell_group_buildings', { colorGroup: space.colorGroup })}
                  >
                    Jual Semua Bangunan Grup
                  </button>
                )}
                {!prop.mortgaged ? (
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => act('game:mortgage', { spaceIndex })}
                  >
                    <Lock size={14} /> Gadai (+${mortgageVal})
                  </button>
                ) : (
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => act('game:unmortgage', { spaceIndex })}
                  >
                    <Unlock size={14} /> Tebus Gadai (-${unmortgageCost})
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="panel-card" style={{ background: '#0e172a' }}>
            <h4 style={{ marginTop: 0 }}>{space.name}</h4>
            <p style={{ color: '#cbd5e1', marginBottom: 0 }}>
              {space.type === 'go' && 'Terima gaji $200 setiap kali kamu melewati atau berhenti di GO.'}
              {space.type === 'jail' &&
                'Jika mendarat di sini secara normal, kamu hanya berkunjung tanpa denda. Jika masuk Penjara, lempar dadu kembar dalam 3 giliran, bayar $50, atau pakai Kartu Bebas Penjara.'}
              {space.type === 'free_parking' && 'Tempat beristirahat gratis — tidak ada denda, transaksi tetap berjalan seperti biasa.'}
              {space.type === 'go_to_jail' && 'Langsung masuk ke Penjara. Jangan melewati GO, jangan terima $200.'}
              {space.type === 'tax' && `Bayar pajak sebesar $${space.taxAmount} ke Bank saat berhenti di petak ini.`}
              {space.type === 'chance' && 'Ambil kartu Kesempatan teratas dan jalankan instruksinya seketika.'}
              {space.type === 'community_chest' &&
                'Ambil kartu Dana Umum teratas dan jalankan instruksinya seketika.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
